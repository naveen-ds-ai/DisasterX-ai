import { NextRequest, NextResponse } from "next/server";
import { getAppDb } from "@/lib/storage/app-db";
import { requireAuth } from "@/lib/security/auth";
import { AppError, safeErrorResponse } from "@/lib/security/errors";
import { detectionsToCsv, detectionsToGeoJson } from "@/lib/geo/export";
import { GeoreferencedDetection, AccuracyStatus } from "@/lib/geo/georeference";
import { generateDisasterReportPdf } from "@/lib/reports/generator";
import { DetectionClass } from "@/lib/cv/detector";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const jobId = req.nextUrl.searchParams.get("jobId");
    const format = (req.nextUrl.searchParams.get("format") || "pdf").toLowerCase();

    if (!jobId) {
      throw new AppError("jobId query parameter is required.", 400, "MISSING_JOB_ID");
    }
    if (format !== "pdf" && format !== "csv" && format !== "geojson") {
      throw new AppError("Format must be pdf, csv, or geojson.", 400, "INVALID_FORMAT");
    }

    const db = await getAppDb();
    const job = await db
      .prepare("SELECT * FROM analysis_jobs WHERE id = ?")
      .get(jobId) as Record<string, unknown> | undefined;

    if (!job) {
      throw new AppError("Analysis job not found.", 404, "JOB_NOT_FOUND");
    }
    if (user.role !== "admin" && user.role !== "analyst" && job.user_id !== user.id) {
      throw new AppError("Access denied for this report.", 403, "FORBIDDEN");
    }

    const rawDetections = await db
      .prepare("SELECT * FROM detections WHERE job_id = ? ORDER BY frame_index ASC, confidence DESC")
      .all(jobId) as Array<Record<string, unknown>>;

    const detections: Array<
      GeoreferencedDetection & { id: string; jobId: string; mode: string; timestampIso: string }
    > = rawDetections.map((d) => ({
      id: String(d.id),
      jobId: String(d.job_id),
      mode: String(job.mode),
      timestampIso: String(d.created_at),
      frameIndex: Number(d.frame_index),
      timestampSec: Number(d.timestamp_sec),
      objectClass: String(d.object_class) as DetectionClass,
      confidence: Number(d.confidence),
      bbox: JSON.parse(String(d.bbox_json)),
      severity: String(d.severity) as "low" | "moderate" | "high" | "critical",
      lat: d.lat === null ? null : Number(d.lat),
      lon: d.lon === null ? null : Number(d.lon),
      altitudeMeters: d.altitude === null ? null : Number(d.altitude),
      accuracyStatus: String(d.accuracy_status) as AccuracyStatus,
      accuracyMeters: d.accuracy_meters === null ? null : Number(d.accuracy_meters),
      georefNote: String(d.accuracy_status),
    }));

    const safeFileBase = `disasterx-report-${jobId.slice(0, 8)}`;

    if (format === "geojson") {
      const geojson = detectionsToGeoJson(detections);
      return new NextResponse(JSON.stringify(geojson, null, 2), {
        headers: {
          "Content-Type": "application/geo+json; charset=utf-8",
          "Content-Disposition": `attachment; filename="${safeFileBase}.geojson"`,
        },
      });
    }

    if (format === "csv") {
      const csv = detectionsToCsv(detections);
      return new NextResponse(csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${safeFileBase}.csv"`,
        },
      });
    }

    const pdfBytes = await generateDisasterReportPdf({
      id: String(job.id),
      title: String(job.title),
      sourceType: String(job.source_type),
      filename: String(job.filename),
      fileMime: String(job.file_mime),
      fileSize: Number(job.file_size),
      mode: String(job.mode) as "LIVE_INFERENCE" | "DEMO_MODE",
      hitlStatus: String(job.hitl_status),
      hitlNotes: job.hitl_notes ? String(job.hitl_notes) : null,
      hitlReviewedAt: job.hitl_reviewed_at ? String(job.hitl_reviewed_at) : null,
      createdAt: String(job.created_at),
      metadata: JSON.parse(String(job.metadata_json || "{}")),
      georefSummary: JSON.parse(String(job.georef_json || "{}")),
      summary: JSON.parse(String(job.summary_json || "{}")),
      detections,
    });

    return new NextResponse(Buffer.from(pdfBytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${safeFileBase}.pdf"`,
      },
    });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
