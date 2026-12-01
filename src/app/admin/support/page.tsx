"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Inbox, Mail, Search } from "lucide-react";
import { apiFetch } from "@/lib/client-api";
import { useAuth } from "@/components/auth/AuthContext";
import { GlassCard } from "@/components/ui/GlassCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { VirtualTable } from "@/components/ui/VirtualTable";

interface TicketMessage {
  id: string;
  sender_type: string;
  sender_email: string;
  body: string;
  email_sent: number;
  email_provider: string | null;
  created_at: string;
}

interface AdminTicket {
  id: string;
  ticket_ref: string;
  user_email: string;
  subject: string;
  category: string;
  status: string;
  assigned_to: string | null;
  internal_notes: string;
  created_at: string;
  updated_at: string;
  messages: TicketMessage[];
}

export default function AdminSupportPage() {
  const { user, loading } = useAuth();
  const [tickets, setTickets] = useState<AdminTicket[]>([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [selected, setSelected] = useState<AdminTicket | null>(null);

  const [nextStatus, setNextStatus] = useState("IN_PROGRESS");
  const [assignedTo, setAssignedTo] = useState("");
  const [internalNotes, setInternalNotes] = useState("");
  const [replyMessage, setReplyMessage] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadTickets = useCallback(async () => {
    if (!user || user.role !== "admin") return;
    const res = await apiFetch<{ tickets: AdminTicket[] }>(
      `/api/admin/support?q=${encodeURIComponent(query)}&status=${encodeURIComponent(statusFilter)}`
    );
    setTickets(res.tickets || []);
    if (selected) {
      const updated = res.tickets.find((t) => t.id === selected.id) || null;
      setSelected(updated);
    }
  }, [user, query, statusFilter, selected]);

  useEffect(() => {
    // State updates happen after the asynchronous ticket request completes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadTickets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, statusFilter]);

  const selectTicket = (t: AdminTicket) => {
    setSelected(t);
    setNextStatus(t.status);
    setAssignedTo(t.assigned_to || "");
    setInternalNotes(t.internal_notes || "");
    setReplyMessage("");
    setFeedback(null);
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setFeedback(null);
    try {
      const res = await apiFetch<{
        status: string;
        replyEmailResult: { sent: boolean; provider: string; error: string | null } | null;
      }>("/api/admin/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticketId: selected.id,
          status: nextStatus,
          assignedTo: assignedTo || null,
          internalNotes,
          replyMessage: replyMessage.trim() ? replyMessage.trim() : undefined,
        }),
      });
      setReplyMessage("");
      setFeedback(
        res.replyEmailResult
          ? res.replyEmailResult.sent
            ? `Updated ticket & sent email via ${res.replyEmailResult.provider}.`
            : `Updated ticket, but email reply was not sent: ${res.replyEmailResult.error}`
          : "Ticket updated successfully."
      );
      await loadTickets();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Update failed.");
    }
  };

  if (loading) return <div className="p-8 text-center text-xs text-cyan-300">Verifying RBAC...</div>;

  if (!user || user.role !== "admin") {
    return (
      <GlassCard title="Restricted Admin Support Console" subtitle="RBAC Protected (/admin/support)">
        <p className="text-xs text-rose-200">
          Administrator role required.{" "}
          <Link href="/login" className="text-cyan-300 underline">
            Sign in as admin
          </Link>
          .
        </p>
      </GlassCard>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Admin Support &amp; Ticket Console</h1>
          <p className="text-xs text-slate-400">
            Search, assign, update lifecycle status, reply via configured email provider, and store
            internal resolution notes.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          <div className="flex items-center gap-1 rounded-xl border border-cyan-500/25 bg-cosmos-950 px-2.5 py-1.5">
            <Search className="h-3.5 w-3.5 text-cyan-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ref, email, subject..."
              className="bg-transparent text-white focus:outline-none"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-cyan-500/25 bg-cosmos-950 px-3 py-1.5 text-white"
          >
            <option value="ALL">All Statuses</option>
            <option value="OPEN">OPEN</option>
            <option value="IN_PROGRESS">IN PROGRESS</option>
            <option value="WAITING_FOR_USER">WAITING FOR USER</option>
            <option value="RESOLVED">RESOLVED</option>
            <option value="CLOSED">CLOSED</option>
          </select>
          <button
            type="button"
            onClick={() => void loadTickets()}
            className="rounded-xl bg-cyan-500/20 border border-cyan-400/40 px-3 py-1.5 font-semibold text-cyan-200"
          >
            Search
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <GlassCard className="lg:col-span-6" title="Support Queue" rightSlot={<Inbox className="h-4 w-4 text-cyan-400" />}>
          <VirtualTable
            rows={tickets}
            columns={[
              {
                key: "ref",
                header: "Ref",
                render: (t) => (
                  <button
                    type="button"
                    onClick={() => selectTicket(t)}
                    className="font-mono text-cyan-300 underline"
                  >
                    {t.ticket_ref}
                  </button>
                ),
              },
              { key: "email", header: "User", render: (t) => t.user_email },
              { key: "subj", header: "Subject", render: (t) => t.subject },
              {
                key: "status",
                header: "Status",
                render: (t) => <StatusBadge label={t.status} tone={t.status === "RESOLVED" || t.status === "CLOSED" ? "emerald" : "amber"} />,
              },
            ]}
            emptyText="No support tickets match the current filter."
          />
        </GlassCard>

        <GlassCard className="lg:col-span-6" title="Ticket Inspection & Email Reply" rightSlot={<Mail className="h-4 w-4 text-cyan-400" />}>
          {!selected ? (
            <p className="text-xs text-slate-400">
              Select a ticket reference on the left to inspect its message history and reply.
            </p>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="rounded-xl border border-slate-800 bg-cosmos-950/70 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-cyan-300">{selected.ticket_ref}</span>
                  <span className="text-slate-400">{selected.category}</span>
                </div>
                <div className="mt-1 font-semibold text-white">{selected.subject}</div>
                <div className="text-slate-400">From: {selected.user_email}</div>
              </div>

              <div className="max-h-48 space-y-2 overflow-auto">
                {selected.messages.map((m) => (
                  <div key={m.id} className="rounded-lg border border-slate-800 bg-black/40 p-2.5">
                    <div className="flex justify-between font-mono text-[10px] text-slate-400">
                      <span>
                        {m.sender_type.toUpperCase()} ({m.sender_email})
                      </span>
                      <span>{new Date(m.created_at).toLocaleString()}</span>
                    </div>
                    <p className="mt-1 text-slate-200 whitespace-pre-wrap">{m.body}</p>
                  </div>
                ))}
              </div>

              <form onSubmit={handleUpdate} className="space-y-3 border-t border-slate-800 pt-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-slate-300">Status</label>
                    <select
                      value={nextStatus}
                      onChange={(e) => setNextStatus(e.target.value)}
                      className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-2.5 py-2 text-white"
                    >
                      <option value="OPEN">OPEN</option>
                      <option value="IN_PROGRESS">IN PROGRESS</option>
                      <option value="WAITING_FOR_USER">WAITING FOR USER</option>
                      <option value="RESOLVED">RESOLVED</option>
                      <option value="CLOSED">CLOSED</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-slate-300">Assigned Operator</label>
                    <input
                      type="text"
                      value={assignedTo}
                      onChange={(e) => setAssignedTo(e.target.value)}
                      placeholder="admin@..."
                      className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-2.5 py-2 text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-slate-300">Internal Resolution Notes</label>
                  <textarea
                    rows={2}
                    value={internalNotes}
                    onChange={(e) => setInternalNotes(e.target.value)}
                    className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 p-2 text-white"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-slate-300">Reply to User via Email (Optional)</label>
                  <textarea
                    rows={3}
                    value={replyMessage}
                    onChange={(e) => setReplyMessage(e.target.value)}
                    placeholder="Type response to deliver via configured email provider..."
                    className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 p-2 text-white"
                  />
                </div>

                <button
                  type="submit"
                  className="rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2 font-semibold text-white"
                >
                  Save Update &amp; Send Reply
                </button>
                {feedback && <p className="text-cyan-300">{feedback}</p>}
              </form>
            </div>
          )}
        </GlassCard>
      </div>
    </div>
  );
}
