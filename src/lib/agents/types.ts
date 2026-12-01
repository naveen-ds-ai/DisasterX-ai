export const AGENT_NAMES = [
  "Disaster Detection Agent",
  "Object Detection Agent",
  "Geospatial Agent",
  "Damage Assessment Agent",
  "Risk Analysis Agent",
  "Resource Planning Agent",
  "Emergency Response Agent",
  "Report Generation Agent",
] as const;

export type AgentName = (typeof AGENT_NAMES)[number];

export type AgentStepStatus =
  | "pending"
  | "running"
  | "completed"
  | "awaiting_approval"
  | "approved"
  | "rejected"
  | "error";

export interface AgentRunRecord {
  id: string;
  jobId: string;
  agentName: AgentName;
  stepOrder: number;
  status: AgentStepStatus;
  output: Record<string, unknown>;
  errorMessage: string | null;
  startedAt: string;
  completedAt: string | null;
}

export interface PriorityLocation {
  rank: number;
  label: string;
  lat: number | null;
  lon: number | null;
  riskScore: number;
  rationale: string;
  observedDrivers: string[];
}

export interface ResponseRecommendationItem {
  id: string;
  provenance: "AI_GENERATED_RECOMMENDATION";
  priority: "critical" | "high" | "moderate";
  actionTitle: string;
  suggestedResource: string;
  routeAccessibilityNote: string;
  evacuationConsideration: string;
  explainableRationale: string;
  requiresHumanApproval: true;
}

export interface EmergencyPlanBundle {
  provenanceBoundary: {
    aiLabel: string;
    officialLabel: string;
    notice: string;
  };
  highPriorityLocations: PriorityLocation[];
  recommendations: ResponseRecommendationItem[];
  officialInstructionsNotice: string;
}
