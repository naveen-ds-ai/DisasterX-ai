import { z } from "zod";

export const SUPPORT_CATEGORIES = [
  "Login and account problems",
  "API configuration",
  "AI agent errors",
  "Satellite and map integration",
  "File upload problems",
  "Report generation",
  "Security and privacy",
  "Other technical issues",
] as const;

export const TICKET_STATUSES = [
  "OPEN",
  "IN_PROGRESS",
  "WAITING_FOR_USER",
  "RESOLVED",
  "CLOSED",
] as const;

export const DETECTION_CLASSES = [
  "People",
  "Vehicles",
  "Buildings",
  "Roads",
  "Flooded regions",
  "Damaged structures",
  "Blocked roads",
] as const;

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").max(160),
  password: z.string().min(8, "Password must be at least 8 characters.").max(128),
});

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters.").max(100),
  email: z.string().trim().email("Enter a valid email address.").max(160),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128)
    .regex(/[A-Z]/, "Password must include at least one uppercase letter.")
    .regex(/[0-9]/, "Password must include at least one number."),
});

export const supportTicketCreateSchema = z.object({
  userEmail: z.string().trim().email("Valid email address is required.").max(160),
  subject: z.string().trim().min(4, "Subject is too short.").max(160),
  category: z.enum(SUPPORT_CATEGORIES),
  message: z.string().trim().min(15, "Please describe the issue (at least 15 characters).").max(5000),
  // Anti-spam honeypot field: must remain empty
  website: z.string().max(0, "Automated spam submission rejected.").optional().default(""),
  // Human verification challenge answer (server-verified arithmetic token)
  captchaChallenge: z.string().min(1).max(200).optional(),
  captchaAnswer: z.string().trim().max(20).optional(),
});

export const adminTicketUpdateSchema = z.object({
  ticketId: z.string().uuid(),
  status: z.enum(TICKET_STATUSES).optional(),
  assignedTo: z.string().trim().max(160).nullable().optional(),
  internalNotes: z.string().max(5000).optional(),
  replyMessage: z.string().trim().min(2).max(5000).optional(),
});

export const hitlDecisionSchema = z.object({
  jobId: z.string().uuid(),
  decision: z.enum(["approved", "rejected"]),
  notes: z.string().trim().min(3, "Provide approval/rejection rationale.").max(2000),
});

export const adminSettingsUpdateSchema = z.object({
  cvProvider: z.enum(["none", "custom-http", "roboflow", "gemini-multimodal"]).optional(),
  cvEndpoint: z.string().trim().max(500).optional(),
  cvApiKey: z.string().trim().max(500).optional(),
  multimodalApiKey: z.string().trim().max(500).optional(),
  multimodalModel: z.string().trim().max(120).optional(),
  sentinelClientId: z.string().trim().max(200).optional(),
  sentinelClientSecret: z.string().trim().max(500).optional(),
  sentinelStacEndpoint: z.string().trim().max(500).optional(),
  isroBhuvanEndpoint: z.string().trim().max(500).optional(),
  isroBhuvanApiKey: z.string().trim().max(500).optional(),
  uavLiveStreamUrl: z.string().trim().max(500).optional(),
  mapProvider: z.enum(["osm-leaflet", "opentopomap", "esri-world-imagery", "custom-tile"]).optional(),
  mapTileUrl: z.string().trim().max(500).optional(),
  emailProvider: z.enum(["none", "resend", "sendgrid", "smtp"]).optional(),
  supportFromEmail: z.union([z.string().trim().email(), z.literal("")]).optional(),
  supportReplyToEmail: z.union([z.string().trim().email(), z.literal("")]).optional(),
  resendApiKey: z.string().trim().max(500).optional(),
  sendgridApiKey: z.string().trim().max(500).optional(),
  smtpHost: z.string().trim().max(255).optional(),
  smtpPort: z.string().trim().max(10).optional(),
  smtpSecure: z.enum(["true", "false"]).optional(),
  smtpUser: z.string().trim().max(255).optional(),
  smtpPass: z.string().trim().max(500).optional(),
});
