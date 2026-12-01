import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAppDb } from "@/lib/storage/app-db";
import {
  attachSessionCookies,
  createSessionForUser,
  hashPassword,
} from "@/lib/security/auth";
import { verifyCsrf } from "@/lib/security/csrf";
import { enforceRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { AppError, safeErrorResponse } from "@/lib/security/errors";
import { logAuditEvent } from "@/lib/security/audit";
import { registerSchema } from "@/lib/validation/schemas";

export async function POST(req: NextRequest) {
  try {
    await enforceRateLimit(req, "auth-register", 6, 60_000);
    verifyCsrf(req);

    const body = await req.json();
    const parsed = registerSchema.parse(body);
    const email = parsed.email.toLowerCase();

    const db = await getAppDb();
    const existing = await db.prepare("SELECT id FROM users WHERE email = ?").get(email);
    if (existing) {
      throw new AppError("An account with this email already exists.", 409, "EMAIL_EXISTS");
    }

    const userId = crypto.randomUUID();
    const now = new Date().toISOString();
    // Least-privilege default: always register as standard 'user'
    await db.prepare(
      "INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'user', ?)"
    ).run(userId, email, parsed.name, hashPassword(parsed.password), now);

    const session = await createSessionForUser(userId, req.headers.get("user-agent"));
    const res = NextResponse.json(
      {
        user: {
          id: userId,
          email,
          name: parsed.name,
          role: "user",
          csrfToken: session.csrfToken,
        },
      },
      { status: 201 }
    );
    attachSessionCookies(res, session.rawToken, session.csrfToken, session.expiresAt);

    await logAuditEvent({
      actorId: userId,
      actorEmail: email,
      action: "AUTH_REGISTER",
      targetType: "user",
      targetId: userId,
      ipAddress: getClientIp(req),
    });

    return res;
  } catch (err) {
    return safeErrorResponse(err);
  }
}
