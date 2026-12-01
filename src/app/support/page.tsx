"use client";

import React, { useCallback, useEffect, useState } from "react";
import { LifeBuoy, MailCheck, Search, Send } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassCard";
import { StatusBadge } from "@/components/ui/StatusBadge";

const ISSUE_CATEGORIES = [
  "Login and account problems",
  "API configuration",
  "AI agent errors",
  "Satellite and map integration",
  "File upload problems",
  "Report generation",
  "Security and privacy",
  "Other technical issues",
] as const;

interface SupportMeta {
  challenge: { question: string; token: string };
  supportEmailConfigured: boolean;
  supportDisplayEmail: string | null;
}

export default function SupportPage() {
  const [meta, setMeta] = useState<SupportMeta | null>(null);
  const [userEmail, setUserEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState<string>(ISSUE_CATEGORIES[0]);
  const [message, setMessage] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [captchaAnswer, setCaptchaAnswer] = useState("");
  const [honeypot, setHoneypot] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdTicket, setCreatedTicket] = useState<{
    ticketRef: string;
    acknowledgementEmail: { sent: boolean; provider: string; error: string | null };
  } | null>(null);

  // Ticket status lookup
  const [lookupRef, setLookupRef] = useState("");
  const [lookupEmail, setLookupEmail] = useState("");
  const [lookupResult, setLookupResult] = useState<{
    ticket: Record<string, unknown>;
    messages: Array<{
      id: string;
      sender_type: string;
      sender_email: string;
      body: string;
      created_at: string;
    }>;
  } | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const refreshChallenge = useCallback(() => {
    fetch("/api/support/tickets")
      .then((r) => r.json())
      .then((d: SupportMeta) => setMeta(d))
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshChallenge();
  }, [refreshChallenge]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setCreatedTicket(null);

    try {
      const fd = new FormData();
      fd.append("userEmail", userEmail);
      fd.append("subject", subject);
      fd.append("category", category);
      fd.append("message", message);
      fd.append("website", honeypot);
      fd.append("captchaChallenge", meta?.challenge.token || "");
      fd.append("captchaAnswer", captchaAnswer);
      if (attachment) fd.append("attachment", attachment);

      const resp = await fetch("/api/support/tickets", {
        method: "POST",
        body: fd,
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || "Failed to submit support request.");
      }

      setCreatedTicket(json);
      setLookupRef(json.ticketRef);
      setLookupEmail(userEmail);
      setSubject("");
      setMessage("");
      setCaptchaAnswer("");
      setAttachment(null);
      refreshChallenge();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit support ticket.");
      refreshChallenge();
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    setLookupResult(null);
    try {
      const resp = await fetch(
        `/api/support/status?ref=${encodeURIComponent(lookupRef)}&email=${encodeURIComponent(lookupEmail)}`
      );
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || "Ticket lookup failed.");
      setLookupResult(json);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : "Lookup error.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Customer Help Centre &amp; Email Support</h1>
          <p className="text-xs text-slate-400">
            Submit technical support tickets, attach diagnostic logs or imagery, and track ticket
            status securely.
          </p>
        </div>
        <StatusBadge
          label={
            meta?.supportEmailConfigured
              ? `Support Email: ${meta.supportDisplayEmail}`
              : "Email Provider Not Yet Configured"
          }
          tone={meta?.supportEmailConfigured ? "emerald" : "amber"}
        />
      </div>

      {meta && !meta.supportEmailConfigured && (
        <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 text-xs text-amber-200">
          Outbound email delivery is currently unconfigured. Tickets are still securely stored with
          a unique reference ID; an administrator can configure Resend, SendGrid, or SMTP and verify
          a real support email address in <code>/admin/settings</code>.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <GlassCard
          className="lg:col-span-7"
          title="Open Support Ticket"
          subtitle="Rate-limited and protected against automated spam submissions"
          rightSlot={<LifeBuoy className="h-4 w-4 text-cyan-400" />}
        >
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {/* Honeypot hidden field */}
            <input
              type="text"
              name="website"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
              className="hidden"
              aria-hidden="true"
            />

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-slate-300">Your Email Address</label>
                <input
                  type="email"
                  required
                  value={userEmail}
                  onChange={(e) => setUserEmail(e.target.value)}
                  placeholder="operator@organization.org"
                  className="w-full rounded-xl border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-slate-300">Issue Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-xl border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
                >
                  {ISSUE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-slate-300">Subject</label>
              <input
                type="text"
                required
                minLength={4}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Brief summary of the issue"
                className="w-full rounded-xl border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-slate-300">Detailed Description</label>
              <textarea
                rows={4}
                required
                minLength={15}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Include steps to reproduce, job ID, or error details..."
                className="w-full rounded-xl border border-cyan-500/25 bg-cosmos-950 p-3 text-white"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-slate-300">
                  Optional Attachment (PNG, JPG, PDF, TXT, LOG, JSON — max 10 MB)
                </label>
                <input
                  type="file"
                  accept=".png,.jpg,.jpeg,.pdf,.txt,.log,.json"
                  onChange={(e) => setAttachment(e.target.files?.[0] || null)}
                  className="w-full rounded-xl border border-dashed border-slate-700 bg-cosmos-950 p-2 text-slate-300"
                />
              </div>

              <div>
                <label className="mb-1 block text-slate-300">
                  Human Verification: {meta?.challenge.question || "Loading..."}
                </label>
                <input
                  type="text"
                  required
                  value={captchaAnswer}
                  onChange={(e) => setCaptchaAnswer(e.target.value)}
                  placeholder="Enter numeric answer"
                  className="w-full rounded-xl border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/15 p-2.5 text-rose-200">
                {error}
              </div>
            )}

            {createdTicket && (
              <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-3 text-emerald-200 space-y-1">
                <div className="flex items-center gap-2 font-semibold">
                  <MailCheck className="h-4 w-4" />
                  Ticket Created: <span className="font-mono">{createdTicket.ticketRef}</span>
                </div>
                <div className="text-[11px]">
                  {createdTicket.acknowledgementEmail.sent
                    ? `Acknowledgement email sent via ${createdTicket.acknowledgementEmail.provider}.`
                    : `Email acknowledgement note: ${createdTicket.acknowledgementEmail.error}`}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 font-semibold text-white hover:brightness-110 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              {submitting ? "Submitting Ticket..." : "Submit Support Ticket"}
            </button>
          </form>
        </GlassCard>

        <GlassCard
          className="lg:col-span-5"
          title="Track Ticket Status"
          subtitle="Enter your unique ticket reference and email address"
          rightSlot={<Search className="h-4 w-4 text-cyan-400" />}
        >
          <form onSubmit={handleLookup} className="space-y-3 text-xs">
            <input
              type="text"
              required
              value={lookupRef}
              onChange={(e) => setLookupRef(e.target.value)}
              placeholder="Ticket Reference (e.g. DX-2026-A1B2C3)"
              className="w-full rounded-xl border border-cyan-500/25 bg-cosmos-950 px-3 py-2 font-mono text-white"
            />
            <input
              type="email"
              required
              value={lookupEmail}
              onChange={(e) => setLookupEmail(e.target.value)}
              placeholder="Ticket Email Address"
              className="w-full rounded-xl border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
            />
            <button
              type="submit"
              className="rounded-xl border border-cyan-400/40 bg-cyan-500/20 px-4 py-2 font-semibold text-cyan-200 hover:bg-cyan-500/30"
            >
              Check Status
            </button>
          </form>

          {lookupError && <p className="mt-3 text-xs text-rose-300">{lookupError}</p>}

          {lookupResult && (
            <div className="mt-4 space-y-3 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-cosmos-950/70 p-3">
                <div>
                  <div className="font-mono font-bold text-cyan-300">
                    {String(lookupResult.ticket.ticket_ref)}
                  </div>
                  <div className="text-slate-300">{String(lookupResult.ticket.subject)}</div>
                </div>
                <StatusBadge label={String(lookupResult.ticket.status)} tone="cyan" />
              </div>

              <div className="max-h-60 space-y-2 overflow-auto">
                {lookupResult.messages.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-lg border border-slate-800 bg-cosmos-950/60 p-2.5"
                  >
                    <div className="flex justify-between font-mono text-[10px] text-slate-400">
                      <span>{m.sender_type.toUpperCase()}</span>
                      <span>{new Date(m.created_at).toLocaleString()}</span>
                    </div>
                    <p className="mt-1 text-slate-200 whitespace-pre-wrap">{m.body}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </GlassCard>
      </div>
    </div>
  );
}
