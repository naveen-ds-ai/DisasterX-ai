import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAppDb } from "@/lib/storage/app-db";
import { requireRole } from "@/lib/security/auth";
import { verifyCsrf } from "@/lib/security/csrf";
import { enforceRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { logAuditEvent } from "@/lib/security/audit";
import { safeErrorResponse } from "@/lib/security/errors";

const createResourceSchema = z.object({
  name: z.string().trim().min(3).max(140),
  resourceType: z.enum(["hospital", "shelter", "rescue_unit", "heliport", "depot"]),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  capacity: z.number().int().min(1).max(100000),
  availableUnits: z.number().int().min(0).max(100000),
  status: z.enum(["operational", "limited", "offline"]),
  address: z.string().trim().min(3).max(200),
});

export async function GET() {
  const db = await getAppDb();
  const resources = await db
    .prepare("SELECT * FROM resources ORDER BY is_sample ASC, resource_type ASC, name ASC")
    .all();

  return NextResponse.json(
    { resources },
    { headers: { "Cache-Control": "public, max-age=30" } }
  );
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireRole(req, ["admin", "analyst"]);
    verifyCsrf(req, user);
    await enforceRateLimit(req, "resources-write", 20, 60_000);

    const parsed = createResourceSchema.parse(await req.json());
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    const db = await getAppDb();
    await db.prepare(
      `INSERT INTO resources (id, name, resource_type, lat, lon, capacity, available_units, status, address, is_sample, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(
      id,
      parsed.name,
      parsed.resourceType,
      parsed.lat,
      parsed.lon,
      parsed.capacity,
      Math.min(parsed.availableUnits, parsed.capacity),
      parsed.status,
      parsed.address,
      now
    );

    await logAuditEvent({
      actorId: user.id,
      actorEmail: user.email,
      action: "RESOURCE_CREATED",
      targetType: "resource",
      targetId: id,
      details: { name: parsed.name, type: parsed.resourceType },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({ id, createdAt: now }, { status: 201 });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
