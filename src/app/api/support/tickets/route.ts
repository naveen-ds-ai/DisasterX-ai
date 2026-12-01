import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAppDb } from "@/lib/storage/app-db";
import { enforceRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { verifyCsrf } from "@/lib/security/csrf";
import { validateAndSaveUpload } from "@/lib/security/upload";
import { createSupportChallenge, verifySupportChallenge } from "@/lib/security/captcha";
import { AppError, safeErrorResponse } from "@/lib/security/errors";
import { logAuditEvent } from "@/lib/security/audit";
import { sendSupportEmail } from "@/lib/email/mailer";
import { getServerSetting } from "@/lib/settings/config";
import { supportTicketCreateSchema } from "@/lib/validation/schemas";

export async function GET() {
  const challenge = createSupportChallenge();
  const [supportFrom, emailProviderValue] = await Promise.all([
    getServerSetting("supportFromEmail"),
    getServerSetting("emailProvider"),
  ]);
  const emailProvider = emailProviderValue || "none";
  return NextResponse.json({
    challenge,
    supportEmailConfigured: Boolean(supportFrom && emailProvider !== "none"),
    supportDisplayEmail: supportFrom || null,
  });
}

export async function POST(req: NextRequest) {
  try {
    await enforceRateLimit(req, "support-submit", 5, 60_000);
    verifyCsrf(req);

    const formData = await req.formData();
    const rawFields = {
      userEmail: String(formData.get("userEmail") || ""),
      subject: String(formData.get("subject") || ""),
      category: String(formData.get("category") || ""),
      message: String(formData.get("message") || ""),
      website: String(formData.get("website") || ""),
      captchaChallenge: String(formData.get("captchaChallenge") || ""),
      captchaAnswer: String(formData.get("captchaAnswer") || ""),
    };

    const parsed = supportTicketCreateSchema.parse(rawFields);

    if (!verifySupportChallenge(parsed.captchaChallenge, parsed.captchaAnswer)) {
      throw new AppError(
        "Human verification challenge failed or expired. Refresh the verification question and try again.",
        400,
        "BOT_CHECK_FAILED"
      );
    }

    const ticketId = crypto.randomUUID();
    const ticketRef = `DX-${new Date().getUTCFullYear()}-${crypto
      .randomBytes(3)
      .toString("hex")
      .toUpperCase()}`;

    let attachmentMeta: {
      safeName: string;
      storedPath: string;
      detectedMime: string;
      size: number;
    } | null = null;

    const attachment = formData.get("attachment");
    if (attachment instanceof File && attachment.size > 0) {
      const buf = Buffer.from(await attachment.arrayBuffer());
      attachmentMeta = validateAndSaveUpload({
        buffer: buf,
        originalName: attachment.name || "attachment.txt",
        claimedMime: attachment.type,
        context: "support_attachment",
        subdir: `support/${ticketRef}`,
      });
    }

    const now = new Date().toISOString();
    const db = await getAppDb();
    await db.prepare(
      `INSERT INTO support_tickets (
        id, ticket_ref, user_email, subject, category, message,
        attachment_name, attachment_path, attachment_mime, attachment_size,
        status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?, ?)`
    ).run(
      ticketId,
      ticketRef,
      parsed.userEmail.toLowerCase(),
      parsed.subject,
      parsed.category,
      parsed.message,
      attachmentMeta?.safeName ?? null,
      attachmentMeta?.storedPath ?? null,
      attachmentMeta?.detectedMime ?? null,
      attachmentMeta?.size ?? null,
      now,
      now
    );

    await db.prepare(
      `INSERT INTO ticket_messages (id, ticket_id, sender_type, sender_email, body, email_sent, email_provider, created_at)
       VALUES (?, ?, 'user', ?, ?, 0, NULL, ?)`
    ).run(crypto.randomUUID(), ticketId, parsed.userEmail.toLowerCase(), parsed.message, now);

    const ackResult = await sendSupportEmail({
      to: parsed.userEmail.toLowerCase(),
      subject: `[${ticketRef}] Support Request Received: ${parsed.subject}`,
      text: [
        `Your DisasterX AI support request has been logged.`,
        ``,
        `Ticket Reference: ${ticketRef}`,
        `Category: ${parsed.category}`,
        `Status: OPEN`,
        ``,
        `Our engineering and operations team will review your request and reply via email.`,
      ].join("\n"),
    });

    await db.prepare(
      `INSERT INTO ticket_messages (id, ticket_id, sender_type, sender_email, body, email_sent, email_provider, created_at)
       VALUES (?, ?, 'system', ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      ticketId,
      (await getServerSetting("supportFromEmail")) || "system-unconfigured",
      ackResult.sent
        ? `Automatic acknowledgement email sent via ${ackResult.provider}.`
        : `Acknowledgement email not sent: ${ackResult.error}`,
      ackResult.sent ? 1 : 0,
      ackResult.provider,
      new Date().toISOString()
    );

    await logAuditEvent({
      actorEmail: parsed.userEmail.toLowerCase(),
      action: "SUPPORT_TICKET_CREATED",
      targetType: "support_ticket",
      targetId: ticketRef,
      details: { category: parsed.category, ackEmailSent: ackResult.sent },
      ipAddress: getClientIp(req),
    });

    return NextResponse.json(
      {
        ticketRef,
        status: "OPEN",
        acknowledgementEmail: ackResult,
        createdAt: now,
      },
      { status: 201 }
    );
  } catch (err) {
    return safeErrorResponse(err);
  }
}
