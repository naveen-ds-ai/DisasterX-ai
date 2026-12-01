import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getAppDb } from "@/lib/storage/app-db";
import { extractVideoFrames } from "@/lib/cv/video";
import { runDisasterInference } from "@/lib/cv/detector";
import { extractUavMetadata } from "@/lib/uav/metadata";
import { parseGeoTiffBuffer } from "@/lib/satellite/geotiff-parser";
import { georeferenceDetections } from "@/lib/geo/georeference";
import { runMultiAgentPipeline } from "@/lib/agents/orchestrator";
import type { AnalysisQueuePayload } from "@/lib/jobs/queue";

export async function processAnalysisMedia(
  input: AnalysisQueuePayload
): Promise<{
  jobId: string;
  mode: "LIVE_INFERENCE" | "DEMO_MODE";
  limitations: string | null;
  metadata: Record<string, unknown>;
  summary: Record<string, unknown>;
}> {
  const db = await getAppDb();
  await db.prepare("UPDATE analysis_jobs SET status = 'processing', updated_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    input.jobId
  );
  const fileBuffer = fs.readFileSync(input.storedPath);
  const isVideo = input.detectedMime.startsWith("video/");
  let imagePathsForCv: string[];
  let frameNote = "Single-frame image analysis.";
  let ffmpegAvailable = false;

  if (isVideo) {
    const extraction = await extractVideoFrames({
      videoPath: input.storedPath,
      outputDir: path.join(path.dirname(input.storedPath), "frames"),
      intervalSeconds: input.intervalSeconds,
      maxFrames: 12,
    });
    ffmpegAvailable = extraction.ffmpegAvailable;
    frameNote = extraction.note;
    imagePathsForCv = extraction.frames.map((frame) => frame.filePath);
    if (imagePathsForCv.length === 0) {
      throw new Error("Video frame extraction produced no analyzable frames.");
    }
  } else {
    imagePathsForCv = [input.storedPath];
  }

  const uavMetadata = !isVideo ? await extractUavMetadata(fileBuffer) : null;
  const geoTiffMetadata =
    input.detectedMime === "image/tiff" ? await parseGeoTiffBuffer(fileBuffer) : null;

  const inference = await runDisasterInference({
    imagePaths: imagePathsForCv,
    filename: input.safeName,
    sourceType: input.sourceType,
    intervalSeconds: input.intervalSeconds,
  });

  const georeferenced = georeferenceDetections(inference.detections, {
    uav: uavMetadata,
    geoTiff: geoTiffMetadata,
  });
  const metadata = {
    uav: uavMetadata,
    geoTiff: geoTiffMetadata,
    video: isVideo
      ? {
          ffmpegAvailable,
          note: frameNote,
          intervalSeconds: input.intervalSeconds,
        }
      : null,
    provider: inference.provider,
  };
  const now = new Date().toISOString();

  await db.prepare("DELETE FROM detections WHERE job_id = ?").run(input.jobId);
  const insertDetection = db.prepare(
    `INSERT INTO detections (
      id, job_id, frame_index, timestamp_sec, object_class, confidence, bbox_json,
      lat, lon, altitude, accuracy_status, accuracy_meters, severity, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const detection of georeferenced.records) {
    await insertDetection.run(
      crypto.randomUUID(),
      input.jobId,
      detection.frameIndex,
      detection.timestampSec,
      detection.objectClass,
      detection.confidence,
      JSON.stringify(detection.bbox),
      detection.lat,
      detection.lon,
      detection.altitudeMeters,
      detection.accuracyStatus,
      detection.accuracyMeters,
      detection.severity,
      now
    );
  }

  await db.prepare(
    `UPDATE analysis_jobs
     SET mode = ?, status = 'processing', metadata_json = ?, georef_json = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    inference.mode,
    JSON.stringify(metadata),
    JSON.stringify(georeferenced.summary),
    now,
    input.jobId
  );

  const { summary } = await runMultiAgentPipeline({
    jobId: input.jobId,
    sourceType: input.sourceType,
    mode: inference.mode,
    limitations: inference.limitations,
    detections: georeferenced.records,
    uavMetadata,
    geoTiffMetadata,
  });

  return {
    jobId: input.jobId,
    mode: inference.mode,
    limitations: inference.limitations,
    metadata,
    summary,
  };
}

export async function markAnalysisJobFailed(jobId: string): Promise<void> {
  const db = await getAppDb();
  await db.prepare(
    `UPDATE analysis_jobs
     SET status = 'failed',
         summary_json = ?,
         updated_at = ?
     WHERE id = ?`
  ).run(
    JSON.stringify({ error: "Analysis processing failed. Review worker logs for details." }),
    new Date().toISOString(),
    jobId
  );
}

export async function markAnalysisJobQueued(jobId: string): Promise<void> {
  const db = await getAppDb();
  await db
    .prepare("UPDATE analysis_jobs SET status = 'queued', updated_at = ? WHERE id = ?")
    .run(new Date().toISOString(), jobId);
}
