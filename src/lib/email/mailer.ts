import nodemailer from "nodemailer";
import { getServerSetting } from "@/lib/settings/config";

export interface EmailSendResult {
  sent: boolean;
  provider: string;
  messageId: string | null;
  error: string | null;
}

export async function sendSupportEmail(params: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<EmailSendResult> {
  const [providerValue, fromEmail, replyToValue] = await Promise.all([
    getServerSetting("emailProvider"),
    getServerSetting("supportFromEmail"),
    getServerSetting("supportReplyToEmail"),
  ]);
  const provider = (providerValue || "none").toLowerCase();
  const replyTo = replyToValue || fromEmail;

  if (provider === "none" || !fromEmail) {
    return {
      sent: false,
      provider,
      messageId: null,
      error:
        "Email delivery is not configured. Administrator must configure EMAIL_PROVIDER and a verified SUPPORT_FROM_EMAIL in /admin/settings.",
    };
  }

  if (provider === "resend") {
    const apiKey = await getServerSetting("resendApiKey");
    if (!apiKey) {
      return {
        sent: false,
        provider: "resend",
        messageId: null,
        error: "RESEND_API_KEY is missing.",
      };
    }
    try {
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [params.to],
          reply_to: replyTo || undefined,
          subject: params.subject,
          text: params.text,
          html: params.html,
        }),
        signal: AbortSignal.timeout(10000),
      });
      const json = (await resp.json()) as { id?: string; message?: string };
      if (!resp.ok) {
        return {
          sent: false,
          provider: "resend",
          messageId: null,
          error: json.message || `Resend returned HTTP ${resp.status}`,
        };
      }
      return {
        sent: true,
        provider: "resend",
        messageId: json.id || null,
        error: null,
      };
    } catch (err) {
      return {
        sent: false,
        provider: "resend",
        messageId: null,
        error: err instanceof Error ? err.message : "Resend request failed",
      };
    }
  }

  if (provider === "sendgrid") {
    const apiKey = await getServerSetting("sendgridApiKey");
    if (!apiKey) {
      return {
        sent: false,
        provider: "sendgrid",
        messageId: null,
        error: "SENDGRID_API_KEY is missing.",
      };
    }
    try {
      const resp = await fetch("https://api.sendgrid.com/v3/mail/send", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: params.to }] }],
          from: { email: fromEmail },
          reply_to: replyTo ? { email: replyTo } : undefined,
          subject: params.subject,
          content: [
            { type: "text/plain", value: params.text },
            ...(params.html ? [{ type: "text/html", value: params.html }] : []),
          ],
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!resp.ok) {
        return {
          sent: false,
          provider: "sendgrid",
          messageId: null,
          error: `SendGrid returned HTTP ${resp.status}`,
        };
      }
      return {
        sent: true,
        provider: "sendgrid",
        messageId: resp.headers.get("x-message-id"),
        error: null,
      };
    } catch (err) {
      return {
        sent: false,
        provider: "sendgrid",
        messageId: null,
        error: err instanceof Error ? err.message : "SendGrid request failed",
      };
    }
  }

  if (provider === "smtp") {
    const [host, portValue, secureValue, user, pass] = await Promise.all([
      getServerSetting("smtpHost"),
      getServerSetting("smtpPort"),
      getServerSetting("smtpSecure"),
      getServerSetting("smtpUser"),
      getServerSetting("smtpPass"),
    ]);
    const port = Number(portValue || "587");
    const secure = secureValue === "true";

    if (!host || !user || !pass) {
      return {
        sent: false,
        provider: "smtp",
        messageId: null,
        error: "SMTP host, username, or password is missing.",
      };
    }

    try {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass },
      });
      const info = await transporter.sendMail({
        from: fromEmail,
        replyTo: replyTo || undefined,
        to: params.to,
        subject: params.subject,
        text: params.text,
        html: params.html,
      });
      return {
        sent: true,
        provider: "smtp",
        messageId: info.messageId || null,
        error: null,
      };
    } catch (err) {
      return {
        sent: false,
        provider: "smtp",
        messageId: null,
        error: err instanceof Error ? err.message : "SMTP delivery failed",
      };
    }
  }

  return {
    sent: false,
    provider,
    messageId: null,
    error: `Unsupported email provider: ${provider}`,
  };
}
