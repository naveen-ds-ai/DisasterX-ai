import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { AppError } from "@/lib/security/errors";
import { CSRF_COOKIE_NAME, SessionUser } from "@/lib/security/auth";

export function verifyCsrf(req: NextRequest, user?: SessionUser | null): void {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return;
  }

  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (!origin || !host) {
    throw new AppError("Origin verification headers are required.", 403, "CSRF_ORIGIN_MISSING");
  }
  try {
    const originHost = new URL(origin).host;
    if (originHost !== host) {
      throw new AppError("Cross-origin request blocked by CSRF policy.", 403, "CSRF_ORIGIN_MISMATCH");
    }
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError("Invalid Origin header.", 403, "CSRF_INVALID_ORIGIN");
  }

  // For authenticated state-changing requests, verify double-submit CSRF token
  if (user) {
    const headerToken = req.headers.get("x-csrf-token");
    const cookieToken = req.cookies.get(CSRF_COOKIE_NAME)?.value;
    if (!headerToken || !cookieToken) {
      throw new AppError("Missing CSRF verification token.", 403, "CSRF_TOKEN_MISSING");
    }
    const a = Buffer.from(headerToken);
    const b = Buffer.from(user.csrfToken);
    const c = Buffer.from(cookieToken);
    if (
      a.length !== b.length ||
      a.length !== c.length ||
      !crypto.timingSafeEqual(a, b) ||
      !crypto.timingSafeEqual(a, c)
    ) {
      throw new AppError("Invalid CSRF verification token.", 403, "CSRF_TOKEN_INVALID");
    }
  }
}
