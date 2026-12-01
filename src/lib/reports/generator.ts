import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { GeoreferencedDetection } from "@/lib/geo/georeference";

export interface ReportJobData {
  id: string;
  title: string;
  sourceType: string;
  filename: string;
  fileMime: string;
  fileSize: number;
  mode: "LIVE_INFERENCE" | "DEMO_MODE";
  hitlStatus: string;
  hitlNotes: string | null;
  hitlReviewedAt: string | null;
  createdAt: string;
  metadata: Record<string, unknown>;
  georefSummary: Record<string, unknown>;
  summary: Record<string, unknown>;
  detections: GeoreferencedDetection[];
}

export async function generateDisasterReportPdf(job: ReportJobData): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  let page = pdfDoc.addPage([595.28, 841.89]); // A4
  let y = 800;
  const margin = 44;
  const maxWidth = 507;

  const ensureSpace = (needed: number) => {
    if (y - needed < 50) {
      page = pdfDoc.addPage([595.28, 841.89]);
      y = 800;
    }
  };

  const drawHeading = (text: string, color = rgb(0.05, 0.35, 0.65)) => {
    ensureSpace(28);
    y -= 8;
    page.drawText(text, { x: margin, y, size: 13, font: bold, color });
    y -= 18;
  };

  const drawWrapped = (text: string, size = 9.5, isBold = false, color = rgb(0.12, 0.15, 0.22)) => {
    const activeFont = isBold ? bold : font;
    const words = String(text).replace(/\r?\n/g, " ").split(/\s+/);
    let line = "";
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (activeFont.widthOfTextAtSize(test, size) > maxWidth) {
        ensureSpace(14);
        page.drawText(line, { x: margin, y, size, font: activeFont, color });
        y -= 13;
        line = word;
      } else {
        line = test;
      }
    }
    if (line) {
      ensureSpace(14);
      page.drawText(line, { x: margin, y, size, font: activeFont, color });
      y -= 13;
    }
  };

  // Header
  page.drawText("DISASTERX AI — ASSESSMENT & RESPONSE REPORT", {
    x: margin,
    y,
    size: 15,
    font: bold,
    color: rgb(0.02, 0.22, 0.45),
  });
  y -= 18;
  drawWrapped(`Report ID: ${job.id} | Generated: ${new Date().toISOString()}`, 9);
  drawWrapped(`Mission Title: ${job.title} | Mode: ${job.mode}`, 9, true);

  if (job.mode === "DEMO_MODE") {
    drawWrapped(
      "WARNING [DEMO MODE]: No trained computer vision model or external multimodal API was active. Detections and downstream values are synthetic demonstration placeholders.",
      9,
      true,
      rgb(0.75, 0.2, 0.1)
    );
  }

  // 1. OBSERVED DATA
  drawHeading("1. OBSERVED DATA (Source Metadata & Raw Detections)");
  drawWrapped(
    `Uploaded Media: ${job.filename} (${job.sourceType}, ${job.fileMime}, ${job.fileSize} bytes) | Analyzed At: ${job.createdAt}`
  );
  drawWrapped(`Georeferencing Summary: ${JSON.stringify(job.georefSummary)}`);
  drawWrapped(`Total Detections: ${job.detections.length}`);

  const previewDetections = job.detections.slice(0, 15);
  for (const d of previewDetections) {
    const coordStr =
      d.lat !== null && d.lon !== null ? `(${d.lat}, ${d.lon})` : "Uncalibrated / Unknown GPS";
    drawWrapped(
      `- [${d.objectClass}] conf=${(d.confidence * 100).toFixed(0)}% sev=${d.severity} frame=${d.frameIndex} loc=${coordStr} [${d.accuracyStatus}]`,
      8.5
    );
  }
  if (job.detections.length > 15) {
    drawWrapped(`... ${job.detections.length - 15} additional detection(s) included in CSV/GeoJSON export.`, 8.5);
  }

  // 2. ESTIMATED VALUES
  drawHeading("2. ESTIMATED VALUES (Modeled Impact & Exposure)");
  const estArea = job.summary.estimatedAffectedAreaSqKm ?? 0;
  drawWrapped(
    `Estimated Affected Footprint: ${estArea} sq km (heuristic area proxy from detected hazard regions; requires field survey validation).`
  );
  const priorities = (job.summary.highPriorityLocations as Array<{ label: string; riskScore: number; rationale: string }>) || [];
  if (priorities.length === 0) {
    drawWrapped("No elevated-risk priority zones flagged.");
  } else {
    for (const p of priorities) {
      drawWrapped(`- Priority: ${p.label} | Risk Score: ${p.riskScore}/100 | ${p.rationale}`, 8.5);
    }
  }

  // 3. AI-GENERATED RECOMMENDATIONS
  drawHeading("3. AI-GENERATED RECOMMENDATIONS (Distinct from Official Directives)");
  drawWrapped(
    `Human-in-the-Loop Approval Status: ${job.hitlStatus.toUpperCase()}${
      job.hitlReviewedAt ? ` at ${job.hitlReviewedAt}` : ""
    }${job.hitlNotes ? ` | Reviewer Notes: ${job.hitlNotes}` : ""}`,
    9,
    true
  );

  const recs =
    (job.summary.recommendations as Array<{
      priority: string;
      actionTitle: string;
      suggestedResource: string;
      routeAccessibilityNote: string;
      explainableRationale: string;
    }>) || [];
  for (const r of recs) {
    drawWrapped(
      `[AI RECOMMENDATION - ${r.priority.toUpperCase()}] ${r.actionTitle} | Resource: ${r.suggestedResource} | Route: ${r.routeAccessibilityNote} | Rationale: ${r.explainableRationale}`,
      8.5
    );
  }

  drawHeading("4. VERIFIED OFFICIAL EMERGENCY INSTRUCTIONS BOUNDARY", rgb(0.45, 0.25, 0.05));
  drawWrapped(
    String(
      job.summary.officialInstructionsNotice ||
        "AI recommendations do not replace verified official emergency instructions from civil defense or municipal authorities."
    ),
    9
  );

  return pdfDoc.save();
}
