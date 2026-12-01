import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { getAppDb } from "@/lib/storage/app-db";
import { AppError } from "@/lib/security/errors";
import { getMasterKeyBytes } from "@/lib/security/secrets";

export type UserRole = "user" | "analyst" | "admin";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  csrfToken: string;
}

export const SESSION_COOKIE_NAME = "dx_session";
export const CSRF_COOKIE_NAME = "dx_csrf";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hexDigest] = parts;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hexDigest, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function hashToken(rawToken: string): string {
  return crypto
    .createHmac("sha256", getMasterKeyBytes())
    .update(rawToken)
    .digest("hex");
}

export async function createSessionForUser(
  userId: string,
  userAgent?: string | null
): Promise<{ rawToken: string; csrfToken: string; expiresAt: string }> {
  const db = await getAppDb();
  const rawToken = crypto.randomBytes(32).toString("hex");
  const csrfToken = crypto.randomBytes(24).toString("hex");
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  await db.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, csrf_token, expires_at, created_at, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    userId,
    tokenHash,
    csrfToken,
    expiresAt,
    now.toISOString(),
    userAgent ? userAgent.slice(0, 200) : null
  );
  return { rawToken, csrfToken, expiresAt };
  return { rawToken, csrfToken, expiresAt };
}

export function attachSessionCookies(
  response: NextResponse,
  rawToken: string,
  csrfToken: string,
  expiresAt: string
): void {
  const isProd = process.env.NODE_ENV === "production";
  const expires = new Date(expiresAt);

  response.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    expires,
  });

  // Double-submit readable CSRF cookie paired with session CSRF token
  response.cookies.set(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    expires,
  });
}

export function clearSessionCookies(response: NextResponse): void {
  response.cookies.delete(SESSION_COOKIE_NAME);
  response.cookies.delete(CSRF_COOKIE_NAME);
}

export async function getSessionByRawToken(rawToken: string | undefined | null): Promise<SessionUser | null> {
  if (!rawToken) return null;
  const db = await getAppDb();
  const tokenHash = hashToken(rawToken);
  const row = await db
    .prepare(
      `SELECT u.id, u.email, u.name, u.role, s.csrf_token, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get<{
        id: string;
        email: string;
        name: string;
        role: UserRole;
        csrf_token: string;
        expires_at: string;
      }
    >(tokenHash);

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    return null;
  }

  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    csrfToken: row.csrf_token,
  };
}

export async function getCurrentUserFromCookies(): Promise<SessionUser | null> {
  const store = await cookies();
  const rawToken = store.get(SESSION_COOKIE_NAME)?.value;
  return getSessionByRawToken(rawToken);
}

export async function getUserFromRequest(req: NextRequest): Promise<SessionUser | null> {
  const rawToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  return getSessionByRawToken(rawToken);
}

export async function requireAuth(req: NextRequest): Promise<SessionUser> {
  const user = await getUserFromRequest(req);
  if (!user) {
    throw new AppError("Authentication required.", 401, "UNAUTHORIZED");
  }
  return user;
}

export async function requireRole(req: NextRequest, allowedRoles: UserRole[]): Promise<SessionUser> {
  const user = await requireAuth(req);
  if (!allowedRoles.includes(user.role)) {
    throw new AppError("Insufficient permissions for this resource.", 403, "FORBIDDEN");
  }
  return user;
}

export async function revokeSessionByToken(rawToken: string | undefined | null): Promise<void> {
  if (!rawToken) return;
  const db = await getAppDb();
  await db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(rawToken));
}
