import fs from "node:fs";
import { getServerSetting } from "@/lib/settings/config";

export const SUPPORTED_DETECTION_CLASSES = [
  "People",
  "Vehicles",
  "Buildings",
  "Roads",
  "Flooded regions",
  "Damaged structures",
  "Blocked roads",
] as const;

export type DetectionClass = (typeof SUPPORTED_DETECTION_CLASSES)[number];

export interface RawBoundingBox {
  x: number; // normalized [0..1]
  y: number;
  width: number;
  height: number;
}

export interface RawDetection {
  frameIndex: number;
  timestampSec: number;
  objectClass: DetectionClass;
  confidence: number;
  bbox: RawBoundingBox;
  severity: "low" | "moderate" | "high" | "critical";
}

export interface InferenceResult {
  mode: "LIVE_INFERENCE" | "DEMO_MODE";
  provider: string;
  limitations: string | null;
  detections: RawDetection[];
}

function deterministicDemoHash(seedText: string): number {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function buildDemoModeDetections(params: {
  filename: string;
  sourceType: "satellite" | "uav_image" | "uav_video";
  frameCount: number;
  intervalSeconds: number;
}): InferenceResult {
  const seed = deterministicDemoHash(`${params.filename}:${params.sourceType}`);
  const classes: DetectionClass[] = [
    "Flooded regions",
    "Damaged structures",
    "Blocked roads",
    "Buildings",
    "Vehicles",
    "People",
    "Roads",
  ];
  const severities: Array<"low" | "moderate" | "high" | "critical"> = [
    "critical",
    "high",
    "moderate",
    "low",
  ];

  const detections: RawDetection[] = [];
  const frames = Math.max(1, Math.min(params.frameCount, 6));

  for (let f = 0; f < frames; f++) {
    const countForFrame = f === 0 ? 5 : 2;
    for (let i = 0; i < countForFrame; i++) {
      const idx = (seed + f * 7 + i * 3) % classes.length;
      const objectClass = classes[idx];
      const x = Number((0.08 + (((seed + i * 19 + f * 11) % 65) / 100)).toFixed(3));
      const y = Number((0.1 + (((seed + i * 23 + f * 13) % 60) / 100)).toFixed(3));
      const width = Number((0.12 + (((seed + i * 5) % 18) / 100)).toFixed(3));
      const height = Number((0.1 + (((seed + i * 7) % 16) / 100)).toFixed(3));
      const confidence = Number((0.64 + (((seed + i * 11 + f) % 30) / 100)).toFixed(2));
      const severity =
        objectClass === "Flooded regions" ||
        objectClass === "Damaged structures" ||
        objectClass === "Blocked roads"
          ? severities[(seed + i) % 3]
          : "low";

      detections.push({
        frameIndex: f,
        timestampSec: Number((f * params.intervalSeconds).toFixed(2)),
        objectClass,
        confidence,
        bbox: {
          x: Math.min(x, 0.85),
          y: Math.min(y, 0.85),
          width: Math.min(width, 0.95 - Math.min(x, 0.85)),
          height: Math.min(height, 0.95 - Math.min(y, 0.85)),
        },
        severity,
      });
    }
  }

  return {
    mode: "DEMO_MODE",
    provider: "none (demo-fallback)",
    limitations:
      "DEMO MODE: No trained computer-vision model or external multimodal inference API key is configured. Bounding boxes and class labels shown here are synthetic demonstration placeholders — do NOT use for operational life-safety decisions.",
    detections,
  };
}

function mapClassLabel(raw: string): DetectionClass {
  const lower = raw.toLowerCase();
  if (lower.includes("person") || lower.includes("people") || lower.includes("human")) return "People";
  if (lower.includes("vehicle") || lower.includes("car") || lower.includes("truck") || lower.includes("boat"))
    return "Vehicles";
  if (lower.includes("damage") || lower.includes("collapse") || lower.includes("debris"))
    return "Damaged structures";
  if (lower.includes("block") || lower.includes("obstruct")) return "Blocked roads";
  if (lower.includes("flood") || lower.includes("water") || lower.includes("inundat"))
    return "Flooded regions";
  if (lower.includes("road") || lower.includes("highway") || lower.includes("street")) return "Roads";
  return "Buildings";
}

export async function runDisasterInference(params: {
  imagePaths: string[];
  filename: string;
  sourceType: "satellite" | "uav_image" | "uav_video";
  intervalSeconds: number;
}): Promise<InferenceResult> {
  const [cvProviderValue, cvEndpoint, cvApiKey, multimodalApiKey] = await Promise.all([
    getServerSetting("cvProvider"),
    getServerSetting("cvEndpoint"),
    getServerSetting("cvApiKey"),
    getServerSetting("multimodalApiKey"),
  ]);
  const cvProvider = cvProviderValue || "none";

  // External HTTP CV inference endpoint (when configured)
  if (cvProvider === "custom-http" && cvEndpoint) {
    try {
      const detections: RawDetection[] = [];
      for (let idx = 0; idx < params.imagePaths.length; idx++) {
        const imgPath = params.imagePaths[idx];
        if (!fs.existsSync(imgPath)) continue;
        const imgBase64 = fs.readFileSync(imgPath).toString("base64");
        const resp = await fetch(cvEndpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(cvApiKey ? { Authorization: `Bearer ${cvApiKey}` } : {}),
          },
          body: JSON.stringify({
            image_base64: imgBase64,
            source_type: params.sourceType,
            classes: SUPPORTED_DETECTION_CLASSES,
          }),
          signal: AbortSignal.timeout(15000),
        });
        if (!resp.ok) {
          throw new Error(`CV endpoint returned HTTP ${resp.status}`);
        }
        const data = (await resp.json()) as {
          detections?: Array<{
            class?: string;
            label?: string;
            confidence?: number;
            bbox?: { x: number; y: number; width: number; height: number };
            severity?: "low" | "moderate" | "high" | "critical";
          }>;
        };

        for (const item of data.detections || []) {
          detections.push({
            frameIndex: idx,
            timestampSec: Number((idx * params.intervalSeconds).toFixed(2)),
            objectClass: mapClassLabel(item.class || item.label || "Buildings"),
            confidence: Math.min(1, Math.max(0, Number(item.confidence ?? 0.5))),
            bbox: item.bbox || { x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
            severity: item.severity || "moderate",
          });
        }
      }

      return {
        mode: "LIVE_INFERENCE",
        provider: "custom-http",
        limitations: null,
        detections,
      };
    } catch (err) {
      const fallback = buildDemoModeDetections({
        filename: params.filename,
        sourceType: params.sourceType,
        frameCount: params.imagePaths.length,
        intervalSeconds: params.intervalSeconds,
      });
      fallback.limitations = `DEMO MODE (Fallback after CV inference error: ${
        err instanceof Error ? err.message : "connection failed"
      }). Synthetic placeholder outputs only.`;
      return fallback;
    }
  }

  // Gemini Multimodal API integration when configured
  if (cvProvider === "gemini-multimodal" && multimodalApiKey) {
    try {
      const model = (await getServerSetting("multimodalModel")) || "gemini-2.5-flash";
      const firstImg = params.imagePaths[0];
      if (firstImg && fs.existsSync(firstImg)) {
        const imgBase64 = fs.readFileSync(firstImg).toString("base64");
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model
        )}:generateContent?key=${encodeURIComponent(multimodalApiKey)}`;
        const resp = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: `Analyze this ${params.sourceType} image for disaster objects in JSON: {"detections":[{"class":"People|Vehicles|Buildings|Roads|Flooded regions|Damaged structures|Blocked roads","confidence":0.0-1.0,"bbox":{"x":0-1,"y":0-1,"width":0-1,"height":0-1},"severity":"low|moderate|high|critical"}]}. Return only valid JSON.`,
                  },
                  {
                    inline_data: {
                      mime_type: "image/jpeg",
                      data: imgBase64,
                    },
                  },
                ],
              },
            ],
          }),
          signal: AbortSignal.timeout(20000),
        });
        if (!resp.ok) {
          throw new Error(`Multimodal API HTTP ${resp.status}`);
        }
        const json = (await resp.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
        const cleaned = rawText.replace(/```json|```/g, "").trim();
        const parsed = JSON.parse(cleaned) as {
          detections?: Array<{
            class: string;
            confidence: number;
            bbox: RawBoundingBox;
            severity?: "low" | "moderate" | "high" | "critical";
          }>;
        };

        return {
          mode: "LIVE_INFERENCE",
          provider: `gemini-multimodal:${model}`,
          limitations: null,
          detections: (parsed.detections || []).map((d) => ({
            frameIndex: 0,
            timestampSec: 0,
            objectClass: mapClassLabel(d.class || "Buildings"),
            confidence: Math.min(1, Math.max(0, Number(d.confidence ?? 0.5))),
            bbox: d.bbox || { x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
            severity: d.severity || "moderate",
          })),
        };
      }
    } catch (err) {
      const fallback = buildDemoModeDetections({
        filename: params.filename,
        sourceType: params.sourceType,
        frameCount: params.imagePaths.length,
        intervalSeconds: params.intervalSeconds,
      });
      fallback.limitations = `DEMO MODE (Multimodal API unavailable: ${
        err instanceof Error ? err.message : "error"
      }). Synthetic placeholder outputs only.`;
      return fallback;
    }
  }

  return buildDemoModeDetections({
    filename: params.filename,
    sourceType: params.sourceType,
    frameCount: params.imagePaths.length,
    intervalSeconds: params.intervalSeconds,
  });
}
