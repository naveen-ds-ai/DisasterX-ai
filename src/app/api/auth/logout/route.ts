import { NextRequest, NextResponse } from "next/server";
import {
  clearSessionCookies,
  getUserFromRequest,
  revokeSessionByToken,
  SESSION_COOKIE_NAME,
} from "@/lib/security/auth";
import { verifyCsrf } from "@/lib/security/csrf";
import { safeErrorResponse } from "@/lib/security/errors";
import { logAuditEvent } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";

export async function POST(req: NextRequest) {
  try {
    const user = await getUserFromRequest(req);
    verifyCsrf(req, user);

    const rawToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    await revokeSessionByToken(rawToken);

    if (user) {
      await logAuditEvent({
        actorId: user.id,
        actorEmail: user.email,
        action: "AUTH_LOGOUT",
        targetType: "user",
        targetId: user.id,
        ipAddress: getClientIp(req),
      });
    }

    const res = NextResponse.json({ success: true });
    clearSessionCookies(res);
    return res;
  } catch (err) {
    return safeErrorResponse(err);
  }
}
