import { NextRequest, NextResponse } from "next/server";
import { getAppDb } from "@/lib/storage/app-db";
import { requireAuth } from "@/lib/security/auth";
import { AppError, safeErrorResponse } from "@/lib/security/errors";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const db = await getAppDb();
    const jobId = req.nextUrl.searchParams.get("jobId");
    const limit = Math.min(Math.max(Number(req.nextUrl.searchParams.get("limit") || 20), 1), 100);
    const offset = Math.max(Number(req.nextUrl.searchParams.get("offset") || 0), 0);

    if (jobId) {
      const job = await db
        .prepare("SELECT * FROM analysis_jobs WHERE id = ?")
        .get(jobId) as Record<string, unknown> | undefined;

      if (!job) {
        throw new AppError("Analysis job not found.", 404, "JOB_NOT_FOUND");
      }
      // Prevent IDOR: standard users can only read their own jobs
      if (user.role !== "admin" && user.role !== "analyst" && job.user_id !== user.id) {
        throw new AppError("Access denied for this analysis job.", 403, "FORBIDDEN");
      }

      const detections = await db
        .prepare("SELECT * FROM detections WHERE job_id = ? ORDER BY frame_index ASC, confidence DESC LIMIT 500")
        .all(jobId);
      const agents = await db
        .prepare("SELECT * FROM agent_runs WHERE job_id = ? ORDER BY step_order ASC")
        .all(jobId);

      return NextResponse.json({ job, detections, agents });
    }

    const jobs = await (
      user.role === "admin" || user.role === "analyst"
        ? db
            .prepare(
              `SELECT id, user_id, title, source_type, filename, mode, status, hitl_status, summary_json, created_at
               FROM analysis_jobs ORDER BY created_at DESC LIMIT ? OFFSET ?`
            )
            .all(limit, offset)
        : db
            .prepare(
              `SELECT id, user_id, title, source_type, filename, mode, status, hitl_status, summary_json, created_at
               FROM analysis_jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?`
            )
            .all(user.id, limit, offset)
    );

    return NextResponse.json({ jobs, limit, offset });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
