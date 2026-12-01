import crypto from "node:crypto";
import { getAppDb } from "@/lib/storage/app-db";

export async function logAuditEvent(params: {
  actorId?: string | null;
  actorEmail?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}): Promise<void> {
  try {
    const db = await getAppDb();
    await db.prepare(
      `INSERT INTO audit_logs (id, actor_id, actor_email, action, target_type, target_id, details_json, ip_address, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      params.actorId ?? null,
      params.actorEmail ?? null,
      params.action,
      params.targetType,
      params.targetId ?? null,
      JSON.stringify(params.details ?? {}),
      params.ipAddress ?? null,
      new Date().toISOString()
    );
  } catch (err) {
    console.error("[DisasterX Audit] Failed to write audit log:", err instanceof Error ? err.message : err);
  }
}
