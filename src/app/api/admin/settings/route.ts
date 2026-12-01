import { NextRequest, NextResponse } from "next/server";
import { getAppDb } from "@/lib/storage/app-db";
import { requireRole } from "@/lib/security/auth";
import { verifyCsrf } from "@/lib/security/csrf";
import { enforceRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { logAuditEvent } from "@/lib/security/audit";
import { safeErrorResponse } from "@/lib/security/errors";
import {
  getPublicSafeSettingsSummary,
  setServerSetting,
  SettingKey,
} from "@/lib/settings/config";
import { adminSettingsUpdateSchema } from "@/lib/validation/schemas";

export async function GET(req: NextRequest) {
  try {
    await requireRole(req, ["admin"]);
    const db = await getAppDb();
    let dbConnected = false;
    try {
      const row = await db.prepare("SELECT 1 as ok").get() as { ok: number } | undefined;
      dbConnected = row?.ok === 1;
    } catch {
      dbConnected = false;
    }

    const summary = await getPublicSafeSettingsSummary();
    return NextResponse.json({
      settings: summary,
      databaseHealth: {
        connected: dbConnected,
        engine: process.env.DATABASE_URL ? "postgresql" : "sqlite (node:sqlite)",
        postgresConfigured: Boolean(process.env.DATABASE_URL),
        postgresConnected: process.env.DATABASE_URL ? dbConnected : null,
      },
    });
  } catch (err) {
    return safeErrorResponse(err);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const admin = await requireRole(req, ["admin"]);
    verifyCsrf(req, admin);
    await enforceRateLimit(req, "admin-settings-update", 20, 60_000);

    const parsed = adminSettingsUpdateSchema.parse(await req.json());
    const updatedKeys: string[] = [];

    for (const [k, v] of Object.entries(parsed)) {
      if (v !== undefined) {
        await setServerSetting(k as SettingKey, String(v), admin.email);
        updatedKeys.push(k);
      }
    }

    await logAuditEvent({
      actorId: admin.id,
      actorEmail: admin.email,
      action: "ADMIN_SETTINGS_UPDATED",
      targetType: "system_settings",
      details: { updatedKeys },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({
      success: true,
      updatedKeys,
      settings: await getPublicSafeSettingsSummary(),
    });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
