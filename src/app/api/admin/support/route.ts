import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAppDb } from "@/lib/storage/app-db";
import { requireRole } from "@/lib/security/auth";
import { verifyCsrf } from "@/lib/security/csrf";
import { enforceRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { AppError, safeErrorResponse } from "@/lib/security/errors";
import { logAuditEvent } from "@/lib/security/audit";
import { sendSupportEmail } from "@/lib/email/mailer";
import { adminTicketUpdateSchema } from "@/lib/validation/schemas";

export async function GET(req: NextRequest) {
  try {
    await requireRole(req, ["admin"]);
    const db = await getAppDb();
    const q = req.nextUrl.searchParams.get("q")?.trim() || "";
    const statusFilter = req.nextUrl.searchParams.get("status")?.trim() || "";
    const limit = Math.min(Math.max(Number(req.nextUrl.searchParams.get("limit") || 50), 1), 200);

    let query = `SELECT * FROM support_tickets WHERE 1=1`;
    const params: Array<string | number> = [];

    if (statusFilter && statusFilter !== "ALL") {
      query += ` AND status = ?`;
      params.push(statusFilter);
    }
    if (q) {
      query += ` AND (ticket_ref LIKE ? OR user_email LIKE ? OR subject LIKE ? OR category LIKE ?)`;
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }
    query += ` ORDER BY updated_at DESC LIMIT ?`;
    params.push(limit);

    const tickets = await db.prepare(query).all(...params) as Array<Record<string, unknown>>;

    const msgStmt = db.prepare(
      "SELECT * FROM ticket_messages WHERE ticket_id = ? ORDER BY created_at ASC"
    );
    const enriched = await Promise.all(tickets.map(async (t) => ({
      ...t,
      messages: await msgStmt.all(String(t.id)),
    })));

    return NextResponse.json({ tickets: enriched });
  } catch (err) {
    return safeErrorResponse(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const admin = await requireRole(req, ["admin"]);
    verifyCsrf(req, admin);
    await enforceRateLimit(req, "admin-support-update", 30, 60_000);

    const parsed = adminTicketUpdateSchema.parse(await req.json());
    const db = await getAppDb();
    const ticket = await db
      .prepare("SELECT * FROM support_tickets WHERE id = ?")
      .get(parsed.ticketId) as Record<string, unknown> | undefined;

    if (!ticket) {
      throw new AppError("Support ticket not found.", 404, "TICKET_NOT_FOUND");
    }

    const now = new Date().toISOString();
    const nextStatus = parsed.status ?? String(ticket.status);
    const nextAssigned =
      parsed.assignedTo !== undefined ? parsed.assignedTo : (ticket.assigned_to as string | null);
    const nextNotes =
      parsed.internalNotes !== undefined
        ? parsed.internalNotes
        : String(ticket.internal_notes || "");

    await db.prepare(
      `UPDATE support_tickets
       SET status = ?, assigned_to = ?, internal_notes = ?, updated_at = ?
       WHERE id = ?`
    ).run(nextStatus, nextAssigned, nextNotes, now, parsed.ticketId);

    let replyEmailResult = null;
    if (parsed.replyMessage) {
      replyEmailResult = await sendSupportEmail({
        to: String(ticket.user_email),
        subject: `Re: [${String(ticket.ticket_ref)}] ${String(ticket.subject)}`,
        text: `${parsed.replyMessage}\n\n---\nTicket Reference: ${String(ticket.ticket_ref)}\nCurrent Status: ${nextStatus}`,
      });

      await db.prepare(
        `INSERT INTO ticket_messages (id, ticket_id, sender_type, sender_email, body, email_sent, email_provider, created_at)
         VALUES (?, ?, 'admin', ?, ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        parsed.ticketId,
        admin.email,
        parsed.replyMessage,
        replyEmailResult.sent ? 1 : 0,
        replyEmailResult.provider,
        now
      );
    }

    await logAuditEvent({
      actorId: admin.id,
      actorEmail: admin.email,
      action: "ADMIN_SUPPORT_TICKET_UPDATED",
      targetType: "support_ticket",
      targetId: String(ticket.ticket_ref),
      details: {
        status: nextStatus,
        assignedTo: nextAssigned,
        replied: Boolean(parsed.replyMessage),
        emailSent: replyEmailResult?.sent ?? null,
      },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json({
      success: true,
      ticketRef: ticket.ticket_ref,
      status: nextStatus,
      replyEmailResult,
    });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
