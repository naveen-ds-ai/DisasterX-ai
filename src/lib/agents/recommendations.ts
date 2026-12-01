import { GeoreferencedDetection } from "@/lib/geo/georeference";
import {
  EmergencyPlanBundle,
  PriorityLocation,
  ResponseRecommendationItem,
} from "@/lib/agents/types";

export interface ResourceRow {
  id: string;
  name: string;
  resource_type: string;
  lat: number;
  lon: number;
  capacity: number;
  available_units: number;
  status: string;
  address: string;
  is_sample: number;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function generateResponseRecommendations(params: {
  detections: GeoreferencedDetection[];
  resources: ResourceRow[];
  mode: "LIVE_INFERENCE" | "DEMO_MODE";
}): EmergencyPlanBundle {
  const { detections, resources, mode } = params;

  const peopleCount = detections.filter((d) => d.objectClass === "People").length;
  const damagedCount = detections.filter((d) => d.objectClass === "Damaged structures").length;
  const floodedCount = detections.filter((d) => d.objectClass === "Flooded regions").length;
  const blockedRoads = detections.filter((d) => d.objectClass === "Blocked roads").length;

  const georefed = detections.filter((d) => d.lat !== null && d.lon !== null);
  const sampleCenter =
    georefed.length > 0
      ? {
          lat: Number(
            (georefed.reduce((acc, d) => acc + (d.lat as number), 0) / georefed.length).toFixed(6)
          ),
          lon: Number(
            (georefed.reduce((acc, d) => acc + (d.lon as number), 0) / georefed.length).toFixed(6)
          ),
        }
      : null;

  const highPriorityLocations: PriorityLocation[] = [];
  const criticalDetections = detections
    .filter((d) => d.severity === "critical" || d.severity === "high")
    .slice(0, 5);

  criticalDetections.forEach((d, idx) => {
    const score = Math.min(
      99,
      Math.round(
        d.confidence * 55 +
          (d.severity === "critical" ? 35 : 22) +
          (peopleCount > 0 ? 8 : 0)
      )
    );
    highPriorityLocations.push({
      rank: idx + 1,
      label: `${d.objectClass} Zone #${idx + 1}`,
      lat: d.lat,
      lon: d.lon,
      riskScore: score,
      rationale:
        d.lat !== null && d.lon !== null
          ? `Detected ${d.objectClass} (confidence ${(d.confidence * 100).toFixed(0)}%) at (${d.lat}, ${d.lon}) [${d.accuracyStatus}].`
          : `Detected ${d.objectClass} (confidence ${(d.confidence * 100).toFixed(0)}%) in frame #${d.frameIndex}; coordinates unavailable (uncalibrated source).`,
      observedDrivers: [d.objectClass, `Severity: ${d.severity}`],
    });
  });

  const operationalHospitals = resources.filter(
    (r) => r.resource_type === "hospital" && r.status !== "offline"
  );
  const operationalShelters = resources.filter(
    (r) => r.resource_type === "shelter" && r.status !== "offline"
  );
  const rescueUnits = resources.filter(
    (r) => r.resource_type === "rescue_unit" && r.status !== "offline"
  );

  const pickNearest = (list: ResourceRow[]): string => {
    if (list.length === 0) return "No operational facility recorded in database";
    if (!sampleCenter) {
      const first = list[0];
      return `${first.name} (${first.available_units}/${first.capacity} units available${
        first.is_sample ? " — Sample Inventory" : ""
      })`;
    }
    const sorted = [...list].sort(
      (a, b) =>
        haversineKm(sampleCenter.lat, sampleCenter.lon, a.lat, a.lon) -
        haversineKm(sampleCenter.lat, sampleCenter.lon, b.lat, b.lon)
    );
    const nearest = sorted[0];
    const distKm = haversineKm(sampleCenter.lat, sampleCenter.lon, nearest.lat, nearest.lon).toFixed(1);
    return `${nearest.name} (~${distKm} km straight-line, ${nearest.available_units}/${nearest.capacity} available${
      nearest.is_sample ? " — Sample Inventory" : ""
    })`;
  };

  const recommendations: ResponseRecommendationItem[] = [];

  if (floodedCount > 0 || peopleCount > 0) {
    recommendations.push({
      id: "rec-search-rescue",
      provenance: "AI_GENERATED_RECOMMENDATION",
      priority: peopleCount > 0 ? "critical" : "high",
      actionTitle: "Prioritize Swift-Water & Urban Search-and-Rescue Staging",
      suggestedResource: pickNearest(rescueUnits),
      routeAccessibilityNote:
        blockedRoads > 0
          ? `${blockedRoads} potential blocked road segment(s) detected; verify ground clearance or dispatch amphibious/aerial assets before committing wheeled convoys.`
          : "No blocked road detections in analyzed frames, but field route verification remains mandatory.",
      evacuationConsideration:
        peopleCount > 0
          ? `Detected ${peopleCount} person indicator(s). Consider staging temporary evacuation corridors toward ${pickNearest(operationalShelters)}.`
          : "Assess adjacent occupied structures for precautionary evacuation if inundation persists.",
      explainableRationale: `Driven by ${floodedCount} flooded region detection(s) and ${peopleCount} people detection(s) in ${mode} mode.`,
      requiresHumanApproval: true,
    });
  }

  if (damagedCount > 0) {
    recommendations.push({
      id: "rec-structural-medical",
      provenance: "AI_GENERATED_RECOMMENDATION",
      priority: "high",
      actionTitle: "Deploy Structural Triage & Medical Support Standby",
      suggestedResource: pickNearest(operationalHospitals),
      routeAccessibilityNote:
        blockedRoads > 0
          ? "Primary ground corridors may be obstructed; pre-check heliport/secondary arterial routes."
          : "Confirm structural safety perimeter around damaged buildings before ambulance staging.",
      evacuationConsideration:
        "Establish a safety buffer around compromised structures and route displaced residents to verified shelters.",
      explainableRationale: `Driven by ${damagedCount} damaged structure detection(s) requiring engineering inspection and medical standby.`,
      requiresHumanApproval: true,
    });
  }

  if (blockedRoads > 0 || recommendations.length === 0) {
    recommendations.push({
      id: "rec-corridor-clearance",
      provenance: "AI_GENERATED_RECOMMENDATION",
      priority: blockedRoads > 0 ? "high" : "moderate",
      actionTitle: "Conduct Route Accessibility & Corridor Verification",
      suggestedResource: pickNearest(operationalShelters),
      routeAccessibilityNote:
        blockedRoads > 0
          ? `${blockedRoads} blocked road indicator(s) identified; recommend engineering/debris-clearance reconnaissance before dispatch.`
          : "Baseline reconnaissance completed; validate local municipal road status feeds.",
      evacuationConsideration:
        "Maintain redundant ingress/egress routes for emergency vehicles and civilian evacuation.",
      explainableRationale: `Generated from ${detections.length} total detection(s) across analyzed frames.`,
      requiresHumanApproval: true,
    });
  }

  return {
    provenanceBoundary: {
      aiLabel: "AI-GENERATED RECOMMENDATIONS (REQUIRES HUMAN APPROVAL)",
      officialLabel: "VERIFIED OFFICIAL EMERGENCY INSTRUCTIONS",
      notice:
        mode === "DEMO_MODE"
          ? "Analysis executed in DEMO MODE (no trained CV model configured). AI recommendations below are illustrative decision-support drafts only and are NOT verified official emergency instructions."
          : "AI recommendations are generated by automated decision-support agents and MUST be reviewed and approved by authorized incident commanders before execution. They do not replace official government or emergency-management directives.",
    },
    highPriorityLocations,
    recommendations,
    officialInstructionsNotice:
      "Follow verified directives issued by local emergency management authorities, civil defense, fire/rescue command, and official meteorological/hydrological bulletins.",
  };
}
