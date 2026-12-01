import { NextRequest, NextResponse } from "next/server";
import { getAppDb } from "@/lib/storage/app-db";
import { requireRole } from "@/lib/security/auth";
import { safeErrorResponse } from "@/lib/security/errors";

export async function GET(req: NextRequest) {
  try {
    await requireRole(req, ["admin"]);
    const db = await getAppDb();
    const logs = await db
      .prepare("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100")
      .all();
    return NextResponse.json({ logs });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
