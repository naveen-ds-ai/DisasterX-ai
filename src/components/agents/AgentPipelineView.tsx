"use client";

import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, ShieldAlert, XCircle } from "lucide-react";
import { apiFetch } from "@/lib/client-api";
import { StatusBadge } from "@/components/ui/StatusBadge";

export interface AgentRow {
  id: string;
  agent_name: string;
  step_order: number;
  status: string;
  output_json: string;
  error_message: string | null;
  started_at: string;
  completed_at: string | null;
}

export function AgentPipelineView({
  jobId,
  mode,
  hitlStatus,
  agents,
  summary,
  onDecisionSuccess,
}: {
  jobId: string;
  mode: "LIVE_INFERENCE" | "DEMO_MODE";
  hitlStatus: string;
  agents: AgentRow[];
  summary: Record<string, unknown>;
  onDecisionSuccess?: () => void;
}) {
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const recommendations =
    (summary.recommendations as Array<{
      id: string;
      priority: string;
      actionTitle: string;
      suggestedResource: string;
      routeAccessibilityNote: string;
      evacuationConsideration: string;
      explainableRationale: string;
    }>) || [];

  const submitDecision = async (decision: "approved" | "rejected") => {
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch("/api/agents/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId,
          decision,
          notes: notes.trim() || `Operator ${decision} plan after review.`,
        }),
      });
      setFeedback(`Human-in-the-loop decision recorded: ${decision.toUpperCase()}.`);
      onDecisionSuccess?.();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to submit decision.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {mode === "DEMO_MODE" && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-400/50 bg-amber-500/10 p-4 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <div>
            <strong>DEMO MODE ACTIVE:</strong>{" "}
            {String(
              summary.limitations ||
                "No trained computer vision model or external multimodal API is configured. Agent outputs reflect synthetic demonstration detections."
            )}
          </div>
        </div>
      )}

      {/* 8-Agent Execution Grid */}
      <div className="grid gap-3 md:grid-cols-2">
        {agents.map((agent) => {
          const tone =
            agent.status === "completed" || agent.status === "approved"
              ? "emerald"
              : agent.status === "awaiting_approval"
              ? "amber"
              : agent.status === "rejected" || agent.status === "error"
              ? "rose"
              : "cyan";

          let parsedOut: Record<string, unknown> = {};
          try {
            parsedOut = JSON.parse(agent.output_json);
          } catch {
            // ignore
          }

          return (
            <div
              key={agent.id}
              className="rounded-xl border border-cyan-500/20 bg-cosmos-950/75 p-4 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold text-white">
                  {agent.step_order}. {agent.agent_name}
                </div>
                <StatusBadge label={agent.status.replace("_", " ")} tone={tone} />
              </div>

              <div className="mt-2 flex items-center gap-2 font-mono text-[10px] text-slate-400">
                <Clock className="h-3 w-3 text-cyan-400" />
                Started: {new Date(agent.started_at).toLocaleString()}
              </div>

              {agent.error_message && (
                <div className="mt-2 rounded bg-rose-500/15 p-2 text-rose-200">
                  Error: {agent.error_message}
                </div>
              )}

              <pre className="mt-2.5 max-h-36 overflow-auto rounded-lg border border-slate-800 bg-black/40 p-2 font-mono text-[11px] text-cyan-100">
                {JSON.stringify(parsedOut, null, 2)}
              </pre>
            </div>
          );
        })}
      </div>

      {/* Explicit Separation: AI Recommendations vs Official Instructions */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-cyan-400/35 bg-cyan-500/5 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-cyan-200">
              AI-Generated Recommendations (Advisory Only)
            </h3>
            <StatusBadge label={`HITL: ${hitlStatus}`} tone={hitlStatus === "approved" ? "emerald" : hitlStatus === "rejected" ? "rose" : "amber"} />
          </div>
          <div className="space-y-3">
            {recommendations.map((rec) => (
              <div
                key={rec.id}
                className="rounded-xl border border-cyan-500/20 bg-cosmos-950/70 p-3 text-xs space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">{rec.actionTitle}</span>
                  <StatusBadge
                    label={rec.priority}
                    tone={rec.priority === "critical" ? "rose" : "amber"}
                  />
                </div>
                <div className="text-slate-300">
                  <strong className="text-cyan-300">Suggested Resource:</strong> {rec.suggestedResource}
                </div>
                <div className="text-slate-300">
                  <strong className="text-cyan-300">Accessibility:</strong> {rec.routeAccessibilityNote}
                </div>
                <div className="text-slate-300">
                  <strong className="text-cyan-300">Evacuation:</strong> {rec.evacuationConsideration}
                </div>
                <div className="text-slate-400">
                  <strong>Rationale:</strong> {rec.explainableRationale}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/5 p-5 text-xs">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-emerald-200">
              <ShieldAlert className="h-4 w-4 text-emerald-400" />
              Verified Official Emergency Instructions Boundary
            </div>
            <p className="leading-relaxed text-slate-200">
              {String(
                summary.officialInstructionsNotice ||
                  "AI outputs above are decision-support recommendations only. Always follow verified directives from local emergency management, civil defense, fire/rescue command, and official meteorological authorities."
              )}
            </p>
          </div>

          <div className="rounded-2xl border border-amber-400/35 bg-cosmos-900/90 p-5 text-xs space-y-3">
            <h3 className="text-sm font-semibold text-amber-200">
              Human-in-the-Loop (HITL) Approval Gate
            </h3>
            <p className="text-slate-300">
              Emergency response plans cannot be finalized without an authorized operator review and
              recorded audit log decision.
            </p>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Enter field verification or commander approval notes..."
              className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 p-2.5 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitDecision("approved")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/50 px-3.5 py-2 font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                Approve Plan
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitDecision("rejected")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500/20 border border-rose-400/50 px-3.5 py-2 font-semibold text-rose-200 hover:bg-rose-500/30 disabled:opacity-50"
              >
                <XCircle className="h-4 w-4" />
                Reject / Hold Plan
              </button>
            </div>
            {feedback && <div className="text-cyan-300">{feedback}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
