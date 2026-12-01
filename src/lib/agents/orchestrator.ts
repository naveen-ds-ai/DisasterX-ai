import crypto from "node:crypto";
import { getAppDb } from "@/lib/storage/app-db";
import { GeoreferencedDetection } from "@/lib/geo/georeference";
import { GeoTiffMetadata } from "@/lib/satellite/geotiff-parser";
import { UavCameraMetadata } from "@/lib/uav/metadata";
import { AGENT_NAMES, AgentName, AgentStepStatus } from "@/lib/agents/types";
import { generateResponseRecommendations, ResourceRow } from "@/lib/agents/recommendations";

export interface OrchestratorInput {
  jobId: string;
  sourceType: "satellite" | "uav_image" | "uav_video";
  mode: "LIVE_INFERENCE" | "DEMO_MODE";
  limitations: string | null;
  detections: GeoreferencedDetection[];
  uavMetadata: UavCameraMetadata | null;
  geoTiffMetadata: GeoTiffMetadata | null;
}

async function recordAgentStep(params: {
  jobId: string;
  agentName: AgentName;
  stepOrder: number;
  status: AgentStepStatus;
  output: Record<string, unknown>;
  errorMessage?: string | null;
  startedAt: string;
  completedAt?: string | null;
}): Promise<void> {
  const db = await getAppDb();
  await db.prepare(
    `INSERT INTO agent_runs (id, job_id, agent_name, step_order, status, output_json, error_message, started_at, completed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    params.jobId,
    params.agentName,
    params.stepOrder,
    params.status,
    JSON.stringify(params.output),
    params.errorMessage ?? null,
    params.startedAt,
    params.completedAt ?? new Date().toISOString()
  );
}

export async function runMultiAgentPipeline(input: OrchestratorInput): Promise<{
  summary: Record<string, unknown>;
}> {
  const db = await getAppDb();
  const { jobId, detections, mode, limitations, uavMetadata, geoTiffMetadata } = input;

  // Clear any prior agent runs for idempotency if re-run
  await db.prepare("DELETE FROM agent_runs WHERE job_id = ?").run(jobId);

  const byClass = detections.reduce<Record<string, number>>((acc, d) => {
    acc[d.objectClass] = (acc[d.objectClass] || 0) + 1;
    return acc;
  }, {});

  // 1. Disaster Detection Agent
  const t1 = new Date().toISOString();
  const disasterClasses = ["Flooded regions", "Damaged structures", "Blocked roads"];
  const disasterIndicators = detections.filter((d) => disasterClasses.includes(d.objectClass));
  const disasterOutput = {
    mode,
    limitations,
    disasterIndicatorsCount: disasterIndicators.length,
    floodedRegions: byClass["Flooded regions"] || 0,
    damagedStructures: byClass["Damaged structures"] || 0,
    blockedRoads: byClass["Blocked roads"] || 0,
    estimatedSeverity:
      disasterIndicators.some((d) => d.severity === "critical")
        ? "critical"
        : disasterIndicators.length > 0
        ? "elevated"
        : "low",
  };
  await recordAgentStep({
    jobId,
    agentName: AGENT_NAMES[0],
    stepOrder: 1,
    status: "completed",
    output: disasterOutput,
    startedAt: t1,
  });

  // 2. Object Detection Agent
  const t2 = new Date().toISOString();
  const avgConfidence =
    detections.length > 0
      ? Number(
          (detections.reduce((s, d) => s + d.confidence, 0) / detections.length).toFixed(3)
        )
      : 0;
  const objectOutput = {
    mode,
    totalDetections: detections.length,
    countsByClass: byClass,
    averageConfidence: avgConfidence,
    framesAnalyzed: new Set(detections.map((d) => d.frameIndex)).size || 1,
  };
  await recordAgentStep({
    jobId,
    agentName: AGENT_NAMES[1],
    stepOrder: 2,
    status: "completed",
    output: objectOutput,
    startedAt: t2,
  });

  // 3. Geospatial Agent
  const t3 = new Date().toISOString();
  const georefCount = detections.filter((d) => d.lat !== null && d.lon !== null).length;
  const geoOutput = {
    georeferencedCount: georefCount,
    uncalibratedCount: detections.length - georefCount,
    uavHasGps: uavMetadata?.hasGps ?? false,
    geoTiffValid: geoTiffMetadata?.isGeoTiff ?? false,
    accuracyNote:
      georefCount > 0
        ? detections[0]?.georefNote
        : "No valid GPS or GeoTIFF projection metadata found; coordinates kept null (never fabricated).",
  };
  await recordAgentStep({
    jobId,
    agentName: AGENT_NAMES[2],
    stepOrder: 3,
    status: "completed",
    output: geoOutput,
    startedAt: t3,
  });

  // 4. Damage Assessment Agent
  const t4 = new Date().toISOString();
  const damagedBuildings = byClass["Damaged structures"] || 0;
  const totalBuildings = (byClass["Buildings"] || 0) + damagedBuildings;
  const damageRatio =
    totalBuildings > 0 ? Number((damagedBuildings / totalBuildings).toFixed(2)) : 0;
  const damageOutput = {
    provenance: "ESTIMATED_VALUES",
    affectedBuildings: damagedBuildings,
    totalBuildingsObserved: totalBuildings,
    estimatedDamageRatio: damageRatio,
    infrastructureNotes:
      (byClass["Blocked roads"] || 0) > 0
        ? `${byClass["Blocked roads"]} potentially blocked road segment(s) observed.`
        : "No blocked road obstructions observed in current media.",
  };
  await recordAgentStep({
    jobId,
    agentName: AGENT_NAMES[3],
    stepOrder: 4,
    status: "completed",
    output: damageOutput,
    startedAt: t4,
  });

  // 5. Risk Analysis Agent
  const t5 = new Date().toISOString();
  const resources = await db
    .prepare("SELECT * FROM resources")
    .all() as unknown as ResourceRow[];
  const planBundle = generateResponseRecommendations({
    detections,
    resources,
    mode,
  });
  const riskOutput = {
    provenance: "ESTIMATED_VALUES",
    highPriorityLocationCount: planBundle.highPriorityLocations.length,
    highPriorityLocations: planBundle.highPriorityLocations,
  };
  await recordAgentStep({
    jobId,
    agentName: AGENT_NAMES[4],
    stepOrder: 5,
    status: "completed",
    output: riskOutput,
    startedAt: t5,
  });

  // 6. Resource Planning Agent
  const t6 = new Date().toISOString();
  const sampleInventoryCount = resources.filter((r) => r.is_sample === 1).length;
  const resourceOutput = {
    totalFacilitiesChecked: resources.length,
    sampleInventoryCount,
    dataProvenanceNote:
      sampleInventoryCount === resources.length
        ? "Sample Data: Using baseline seeded facility inventory until live municipal resource feeds are connected."
        : "Combined live and baseline facility inventory.",
    availableHospitals: resources.filter((r) => r.resource_type === "hospital").length,
    availableShelters: resources.filter((r) => r.resource_type === "shelter").length,
    availableRescueUnits: resources.filter((r) => r.resource_type === "rescue_unit").length,
  };
  await recordAgentStep({
    jobId,
    agentName: AGENT_NAMES[5],
    stepOrder: 6,
    status: "completed",
    output: resourceOutput,
    startedAt: t6,
  });

  // 7. Emergency Response Agent (Human-in-the-loop gate)
  const t7 = new Date().toISOString();
  await recordAgentStep({
    jobId,
    agentName: AGENT_NAMES[6],
    stepOrder: 7,
    status: "awaiting_approval",
    output: {
      ...planBundle,
      hitlGate: "Awaiting authorized human operator approval before finalizing emergency dispatch plan.",
    },
    startedAt: t7,
    completedAt: null,
  });

  // 8. Report Generation Agent
  const t8 = new Date().toISOString();
  await recordAgentStep({
    jobId,
    agentName: AGENT_NAMES[7],
    stepOrder: 8,
    status: "completed",
    output: {
      availableFormats: ["PDF", "CSV", "GeoJSON"],
      provenanceSections: ["Observed Data", "Estimated Values", "AI Recommendations"],
      hitlApprovalStatus: "pending_review",
    },
    startedAt: t8,
  });

  const summary = {
    mode,
    limitations,
    totalDetections: detections.length,
    countsByClass: byClass,
    georeferencedCount: georefCount,
    highPriorityLocations: planBundle.highPriorityLocations,
    recommendations: planBundle.recommendations,
    provenanceBoundary: planBundle.provenanceBoundary,
    officialInstructionsNotice: planBundle.officialInstructionsNotice,
    estimatedAffectedAreaSqKm: Number(
      (
        ((byClass["Flooded regions"] || 0) * 0.14 +
          (byClass["Damaged structures"] || 0) * 0.03) ||
        0
      ).toFixed(3)
    ),
  };

  await db.prepare(
    `UPDATE analysis_jobs
     SET status = 'completed', summary_json = ?, hitl_status = 'pending_review', updated_at = ?
     WHERE id = ?`
  ).run(JSON.stringify(summary), new Date().toISOString(), jobId);

  return { summary };
}
