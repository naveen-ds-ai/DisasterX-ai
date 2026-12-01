import { NextRequest, NextResponse } from "next/server";
import { getAppDb } from "@/lib/storage/app-db";
import { requireAuth } from "@/lib/security/auth";
import { verifyCsrf } from "@/lib/security/csrf";
import { enforceRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { AppError, safeErrorResponse } from "@/lib/security/errors";
import { logAuditEvent } from "@/lib/security/audit";
import { hitlDecisionSchema } from "@/lib/validation/schemas";

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    verifyCsrf(req, user);
    await enforceRateLimit(req, "hitl-approve", 20, 60_000);

    const body = await req.json();
    const parsed = hitlDecisionSchema.parse(body);

    const db = await getAppDb();
    const job = await db
      .prepare("SELECT id, user_id, hitl_status FROM analysis_jobs WHERE id = ?")
      .get(parsed.jobId) as { id: string; user_id: string; hitl_status: string } | undefined;

    if (!job) {
      throw new AppError("Analysis job not found.", 404, "JOB_NOT_FOUND");
    }

    // Only admin, analyst, or job owner can submit HITL approval
    if (user.role !== "admin" && user.role !== "analyst" && job.user_id !== user.id) {
      throw new AppError("Not authorized to approve or reject this plan.", 403, "FORBIDDEN");
    }

    const now = new Date().toISOString();
    await db.prepare(
      `UPDATE analysis_jobs
       SET hitl_status = ?, hitl_reviewer_id = ?, hitl_notes = ?, hitl_reviewed_at = ?, updated_at = ?
       WHERE id = ?`
    ).run(parsed.decision, user.id, parsed.notes, now, now, parsed.jobId);

    await db.prepare(
      `UPDATE agent_runs
       SET status = ?, completed_at = ?
       WHERE job_id = ? AND step_order = 7`
    ).run(parsed.decision, now, parsed.jobId);

    await logAuditEvent({
      actorId: user.id,
      actorEmail: user.email,
      action: `HITL_${parsed.decision.toUpperCase()}`,
      targetType: "analysis_job",
      targetId: parsed.jobId,
      details: { notes: parsed.notes, reviewerRole: user.role },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({
      jobId: parsed.jobId,
      hitlStatus: parsed.decision,
      reviewedBy: user.email,
      reviewedAt: now,
      notes: parsed.notes,
    });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
