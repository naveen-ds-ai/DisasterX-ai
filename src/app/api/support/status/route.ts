import { NextRequest, NextResponse } from "next/server";
import { getAppDb } from "@/lib/storage/app-db";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { AppError, safeErrorResponse } from "@/lib/security/errors";

export async function GET(req: NextRequest) {
  try {
    await enforceRateLimit(req, "support-status", 20, 60_000);
    const ref = req.nextUrl.searchParams.get("ref")?.trim().toUpperCase();
    const email = req.nextUrl.searchParams.get("email")?.trim().toLowerCase();

    if (!ref || !email) {
      throw new AppError("Both ticket reference and email are required.", 400, "MISSING_PARAMS");
    }

    const db = await getAppDb();
    const ticket = await db
      .prepare(
        `SELECT id, ticket_ref, user_email, subject, category, status, created_at, updated_at
         FROM support_tickets WHERE ticket_ref = ? AND user_email = ?`
      )
      .get(ref, email) as Record<string, unknown> | undefined;

    if (!ticket) {
      throw new AppError("No matching ticket found for that reference and email.", 404, "TICKET_NOT_FOUND");
    }

    const messages = await db
      .prepare(
        `SELECT id, sender_type, sender_email, body, email_sent, email_provider, created_at
         FROM ticket_messages WHERE ticket_id = ? ORDER BY created_at ASC`
      )
      .all(String(ticket.id));

    return NextResponse.json({ ticket, messages });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
