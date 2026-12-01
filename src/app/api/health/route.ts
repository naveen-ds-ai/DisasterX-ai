import { NextResponse } from "next/server";
import { getAppDb } from "@/lib/storage/app-db";
import { checkFfmpegAvailability } from "@/lib/cv/video";
import { getPublicSafeSettingsSummary } from "@/lib/settings/config";

export async function GET() {
  let dbHealthy = false;
  try {
    const db = await getAppDb();
    const row = await db.prepare("SELECT 1 as ok").get() as { ok: number } | undefined;
    dbHealthy = row?.ok === 1;
  } catch {
    dbHealthy = false;
  }

  const postgresConfigured = Boolean(process.env.DATABASE_URL);
  const ffmpeg = await checkFfmpegAvailability();
  const settings = await getPublicSafeSettingsSummary();
  const healthy = dbHealthy;

  return NextResponse.json({
    status: healthy ? "healthy" : "degraded",
    timestamp: new Date().toISOString(),
    database: { connected: dbHealthy, engine: postgresConfigured ? "postgresql" : "sqlite" },
    postgresMigrationTarget: {
      configured: postgresConfigured,
      connected: postgresConfigured ? dbHealthy : null,
      role: postgresConfigured ? "active application store" : "not configured",
    },
    ffmpeg,
    inferenceMode: settings.ai.inferenceMode,
    secretStorage: settings.secretStorage.backend,
  });
}
