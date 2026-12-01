import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAppDb } from "@/lib/storage/app-db";
import { requireAuth } from "@/lib/security/auth";
import { verifyCsrf } from "@/lib/security/csrf";
import { enforceRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { validateAndSaveUpload } from "@/lib/security/upload";
import { AppError, safeErrorResponse } from "@/lib/security/errors";
import { logAuditEvent } from "@/lib/security/audit";
import { processAnalysisMedia, markAnalysisJobFailed } from "@/lib/analysis/process-media";
import {
  getAnalysisQueue,
  isAnalysisQueueEnabled,
  type AnalysisQueuePayload,
} from "@/lib/jobs/queue";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  let createdJobId: string | null = null;
  try {
    const user = await requireAuth(req);
    verifyCsrf(req, user);
    await enforceRateLimit(req, "media-analyze", 15, 60_000);

    const formData = await req.formData();
    const fileEntry = formData.get("file");
    const sourceTypeRaw = String(formData.get("sourceType") || "uav_image");
    const titleRaw = String(formData.get("title") || "Untitled Assessment").trim();
    const intervalInput = Number(formData.get("frameIntervalSec") || 2);
    const intervalSeconds = Number.isFinite(intervalInput)
      ? Math.min(Math.max(intervalInput, 0.5), 30)
      : 2;

    if (
      sourceTypeRaw !== "satellite" &&
      sourceTypeRaw !== "uav_image" &&
      sourceTypeRaw !== "uav_video"
    ) {
      throw new AppError("Invalid sourceType.", 400, "INVALID_SOURCE_TYPE");
    }

    if (!(fileEntry instanceof File)) {
      throw new AppError("Media file upload is required.", 400, "MISSING_FILE");
    }

    const buffer = Buffer.from(await fileEntry.arrayBuffer());
    const jobId = crypto.randomUUID();
    createdJobId = jobId;
    const upload = validateAndSaveUpload({
      buffer,
      originalName: fileEntry.name || "upload.bin",
      claimedMime: fileEntry.type,
      context: "media",
      subdir: `jobs/${jobId}`,
    });

    const isVideo = upload.detectedMime.startsWith("video/");
    if (sourceTypeRaw === "uav_video" && !isVideo) {
      throw new AppError("Uploaded file is not a supported video format.", 400, "VIDEO_EXPECTED");
    }
    if (sourceTypeRaw !== "uav_video" && isVideo) {
      throw new AppError("Select 'uav_video' sourceType for video uploads.", 400, "IMAGE_EXPECTED");
    }

    const now = new Date().toISOString();
    const title = titleRaw.slice(0, 120) || "Untitled Assessment";
    const queued = isAnalysisQueueEnabled();
    const db = await getAppDb();
    await db
      .prepare(
        `INSERT INTO analysis_jobs (
          id, user_id, title, source_type, filename, file_path, file_mime, file_size,
          mode, status, metadata_json, georef_json, summary_json, hitl_status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DEMO_MODE', ?, '{}', '{}', '{}', 'pending_review', ?, ?)`
      )
      .run(
        jobId,
        user.id,
        title,
        sourceTypeRaw,
        upload.safeName,
        upload.storedPath,
        upload.detectedMime,
        upload.size,
        queued ? "queued" : "processing",
        now,
        now
      );

    const payload: AnalysisQueuePayload = {
      jobId,
      userId: user.id,
      sourceType: sourceTypeRaw,
      title,
      safeName: upload.safeName,
      storedPath: upload.storedPath,
      detectedMime: upload.detectedMime,
      size: upload.size,
      intervalSeconds,
    };

    if (queued) {
      try {
        await getAnalysisQueue().add("process-analysis", payload, { jobId });
      } catch {
        await markAnalysisJobFailed(jobId);
        throw new AppError(
          "Analysis queue is unavailable. The uploaded file was recorded but could not be scheduled.",
          503,
          "QUEUE_UNAVAILABLE"
        );
      }

      await logAuditEvent({
        actorId: user.id,
        actorEmail: user.email,
        action: "ANALYSIS_JOB_QUEUED",
        targetType: "analysis_job",
        targetId: jobId,
        details: { sourceType: sourceTypeRaw, size: upload.size },
        ipAddress: getClientIp(req),
      });

      return NextResponse.json(
        {
          jobId,
          status: "queued",
          mode: "PENDING",
          limitations: null,
          metadata: { queue: "redis", video: isVideo ? { intervalSeconds } : null },
        },
        { status: 202 }
      );
    }

    const result = await processAnalysisMedia(payload);
    await logAuditEvent({
      actorId: user.id,
      actorEmail: user.email,
      action: "ANALYSIS_JOB_COMPLETED",
      targetType: "analysis_job",
      targetId: jobId,
      details: {
        sourceType: sourceTypeRaw,
        mode: result.mode,
        detections: Number(result.summary.totalDetections || 0),
      },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json(
      { ...result, status: "completed" },
      { status: 201 }
    );
  } catch (err) {
    if (createdJobId) {
      try {
        await markAnalysisJobFailed(createdJobId);
      } catch {
        console.error("[DisasterX API] Unable to persist analysis failure status.");
      }
    }
    return safeErrorResponse(err);
  }
}
