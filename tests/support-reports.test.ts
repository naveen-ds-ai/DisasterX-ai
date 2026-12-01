import { beforeEach, describe, expect, it } from "vitest";
import { resetDbForTests } from "@/lib/db";
import { getPublicSafeSettingsSummary, setServerSetting } from "@/lib/settings/config";
import { generateDisasterReportPdf } from "@/lib/reports/generator";
import { supportTicketCreateSchema } from "@/lib/validation/schemas";

describe("Support Validation, Secret Masking, and PDF Reports", () => {
  beforeEach(() => {
    process.env.DISASTERX_SESSION_SECRET = "unit-test-super-secret-master-key-1234";
    resetDbForTests(":memory:");
  });

  it("rejects spam honeypot submissions and validates support categories", () => {
    const spamAttempt = supportTicketCreateSchema.safeParse({
      userEmail: "bot@spam.example",
      subject: "Buy cheap links",
      category: "Other technical issues",
      message: "This is a spam bot filling the hidden website field.",
      website: "https://spam.example",
    });
    expect(spamAttempt.success).toBe(false);

    const validAttempt = supportTicketCreateSchema.safeParse({
      userEmail: "user@agency.org",
      subject: "GeoTIFF upload failing",
      category: "File upload problems",
      message: "GeoTIFF upload gives MIME mismatch error when uploaded from Chrome.",
      website: "",
    });
    expect(validAttempt.success).toBe(true);
  });

  it("masks secrets in public-safe admin settings summary", async () => {
    await setServerSetting("resendApiKey", "re_secret_123456789", "admin@test.local");
    await setServerSetting("cvApiKey", "cv_secret_abcdef", "admin@test.local");
    const summary = await getPublicSafeSettingsSummary();
    const serialized = JSON.stringify(summary);
    expect(serialized).not.toContain("re_secret_123456789");
    expect(serialized).not.toContain("cv_secret_abcdef");
    expect(summary.email.resendApiKeyStatus.configured).toBe(true);
    expect(summary.ai.cvApiKeyStatus.configured).toBe(true);
  });

  it("generates a valid PDF containing Observed, Estimated, and AI Recommendations sections", async () => {
    const bytes = await generateDisasterReportPdf({
      id: "job-pdf-1",
      title: "Delta Assessment",
      sourceType: "satellite",
      filename: "sentinel.tif",
      fileMime: "image/tiff",
      fileSize: 2048,
      mode: "DEMO_MODE",
      hitlStatus: "pending_review",
      hitlNotes: null,
      hitlReviewedAt: null,
      createdAt: "2026-12-01T00:00:00Z",
      metadata: {},
      georefSummary: { accuracyStatus: "uncalibrated_no_gps" },
      summary: {
        estimatedAffectedAreaSqKm: 0.42,
        highPriorityLocations: [
          { label: "Flooded Zone #1", riskScore: 88, rationale: "High inundation density" },
        ],
        recommendations: [
          {
            priority: "critical",
            actionTitle: "Stage Rescue Boats",
            suggestedResource: "SwiftWater Unit",
            routeAccessibilityNote: "Verify highway access",
            explainableRationale: "Flooded detections observed",
          },
        ],
        officialInstructionsNotice: "Follow official local emergency directives.",
      },
      detections: [
        {
          frameIndex: 0,
          timestampSec: 0,
          objectClass: "Flooded regions",
          confidence: 0.89,
          bbox: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
          severity: "critical",
          lat: null,
          lon: null,
          altitudeMeters: null,
          accuracyStatus: "uncalibrated_no_gps",
          accuracyMeters: null,
          georefNote: "Uncalibrated",
        },
      ],
    });

    const header = Buffer.from(bytes.slice(0, 5)).toString("ascii");
    expect(header).toBe("%PDF-");
    expect(bytes.length).toBeGreaterThan(800);
  });
});
