import { GeoreferencedDetection } from "@/lib/geo/georeference";

export function detectionsToGeoJson(
  detections: Array<
    GeoreferencedDetection & {
      id?: string;
      jobId?: string;
      mode?: string;
      timestampIso?: string;
    }
  >
) {
  const features = detections
    .filter((d) => d.lat !== null && d.lon !== null)
    .map((d) => ({
      type: "Feature" as const,
      geometry: {
        type: "Point" as const,
        coordinates:
          d.altitudeMeters !== null
            ? [d.lon as number, d.lat as number, d.altitudeMeters]
            : [d.lon as number, d.lat as number],
      },
      properties: {
        id: d.id || null,
        jobId: d.jobId || null,
        objectClass: d.objectClass,
        confidence: d.confidence,
        severity: d.severity,
        bbox: d.bbox,
        frameIndex: d.frameIndex,
        timestampSec: d.timestampSec,
        timestampIso: d.timestampIso || null,
        accuracyStatus: d.accuracyStatus,
        accuracyMeters: d.accuracyMeters,
        georefNote: d.georefNote,
        inferenceMode: d.mode || "UNKNOWN",
      },
    }));

  return {
    type: "FeatureCollection" as const,
    metadata: {
      generatedAt: new Date().toISOString(),
      totalInputDetections: detections.length,
      georeferencedFeatures: features.length,
      omittedWithoutCoordinates: detections.length - features.length,
    },
    features,
  };
}

function escapeCsvCell(val: unknown): string {
  const s = val === null || val === undefined ? "" : String(val);
  // Prevent CSV formula injection in spreadsheet tools
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function detectionsToCsv(
  detections: Array<
    GeoreferencedDetection & {
      id?: string;
      jobId?: string;
      mode?: string;
      timestampIso?: string;
    }
  >
): string {
  const headers = [
    "id",
    "job_id",
    "inference_mode",
    "timestamp_iso",
    "frame_index",
    "video_timestamp_sec",
    "object_class",
    "confidence",
    "severity",
    "bbox_x",
    "bbox_y",
    "bbox_width",
    "bbox_height",
    "latitude",
    "longitude",
    "altitude_m",
    "accuracy_status",
    "accuracy_meters",
    "georef_note",
  ];

  const rows = detections.map((d) =>
    [
      d.id || "",
      d.jobId || "",
      d.mode || "",
      d.timestampIso || "",
      d.frameIndex,
      d.timestampSec,
      d.objectClass,
      d.confidence,
      d.severity,
      d.bbox.x,
      d.bbox.y,
      d.bbox.width,
      d.bbox.height,
      d.lat ?? "",
      d.lon ?? "",
      d.altitudeMeters ?? "",
      d.accuracyStatus,
      d.accuracyMeters ?? "",
      d.georefNote,
    ]
      .map(escapeCsvCell)
      .join(",")
  );

  return [headers.join(","), ...rows].join("\n");
}
