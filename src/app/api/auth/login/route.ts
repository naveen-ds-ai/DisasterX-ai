import { NextRequest, NextResponse } from "next/server";
import { getAppDb } from "@/lib/storage/app-db";
import {
  attachSessionCookies,
  createSessionForUser,
  UserRole,
  verifyPassword,
} from "@/lib/security/auth";
import { verifyCsrf } from "@/lib/security/csrf";
import { enforceRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { AppError, safeErrorResponse } from "@/lib/security/errors";
import { logAuditEvent } from "@/lib/security/audit";
import { loginSchema } from "@/lib/validation/schemas";

export async function POST(req: NextRequest) {
  try {
    await enforceRateLimit(req, "auth-login", 10, 60_000);
    verifyCsrf(req);

    const body = await req.json();
    const parsed = loginSchema.parse(body);
    const email = parsed.email.toLowerCase();

    const db = await getAppDb();
    const user = await db
      .prepare("SELECT id, email, name, password_hash, role FROM users WHERE email = ?")
      .get(email) as
      | { id: string; email: string; name: string; password_hash: string; role: UserRole }
      | undefined;

    if (!user || !verifyPassword(parsed.password, user.password_hash)) {
      await logAuditEvent({
        actorEmail: email,
        action: "AUTH_LOGIN_FAILED",
        targetType: "user",
        ipAddress: getClientIp(req),
      });
      throw new AppError("Invalid email or password.", 401, "INVALID_CREDENTIALS");
    }

    const session = await createSessionForUser(user.id, req.headers.get("user-agent"));
    const res = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        csrfToken: session.csrfToken,
      },
    });
    attachSessionCookies(res, session.rawToken, session.csrfToken, session.expiresAt);

    await logAuditEvent({
      actorId: user.id,
      actorEmail: user.email,
      action: "AUTH_LOGIN_SUCCESS",
      targetType: "user",
      targetId: user.id,
      ipAddress: getClientIp(req),
    });

    return res;
  } catch (err) {
    return safeErrorResponse(err);
  }
}
