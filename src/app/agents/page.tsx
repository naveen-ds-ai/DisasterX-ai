"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Bot } from "lucide-react";
import { apiFetch } from "@/lib/client-api";
import { useAuth } from "@/components/auth/AuthContext";
import { GlassCard } from "@/components/ui/GlassCard";
import { AgentPipelineView, AgentRow } from "@/components/agents/AgentPipelineView";

interface JobSummaryRow {
  id: string;
  title: string;
  source_type: string;
  mode: "LIVE_INFERENCE" | "DEMO_MODE";
  hitl_status: string;
  created_at: string;
}

function AgentsContent() {
  const { user, loading: authLoading } = useAuth();
  const searchParams = useSearchParams();
  const requestedJobId = searchParams.get("jobId");

  const [jobs, setJobs] = useState<JobSummaryRow[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(requestedJobId);
  const [jobDetail, setJobDetail] = useState<{
    job: JobSummaryRow & { summary_json: string };
    agents: AgentRow[];
  } | null>(null);

  const loadJobDetail = useCallback(async (id: string) => {
    const res = await apiFetch<{
      job: JobSummaryRow & { summary_json: string };
      agents: AgentRow[];
    }>(`/api/analyze/jobs?jobId=${encodeURIComponent(id)}`);
    setJobDetail(res);
  }, []);

  useEffect(() => {
    if (!user) return;
    apiFetch<{ jobs: JobSummaryRow[] }>("/api/analyze/jobs")
      .then((res) => {
        setJobs(res.jobs || []);
        const target = requestedJobId || res.jobs?.[0]?.id || null;
        setSelectedJobId(target);
        if (target) {
          void loadJobDetail(target);
        }
      })
      .catch(() => {});
  }, [user, requestedJobId, loadJobDetail]);

  if (authLoading) {
    return <div className="p-8 text-center text-xs text-cyan-300">Loading agent orchestrator...</div>;
  }

  if (!user) {
    return (
      <GlassCard title="8-Agent AI Orchestrator" subtitle="Authentication required">
        <p className="text-xs text-slate-300">
          Please{" "}
          <Link href="/login" className="text-cyan-300 underline">
            sign in
          </Link>{" "}
          to inspect multi-agent execution runs and perform Human-in-the-Loop approvals.
        </p>
      </GlassCard>
    );
  }

  let parsedSummary: Record<string, unknown> = {};
  if (jobDetail?.job?.summary_json) {
    try {
      parsedSummary = JSON.parse(jobDetail.job.summary_json);
    } catch {
      parsedSummary = {};
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Multi-Agent AI Orchestrator</h1>
          <p className="text-xs text-slate-400">
            Central coordination across 8 specialized disaster-assessment agents with mandatory
            human-in-the-loop approval.
          </p>
        </div>

        {jobs.length > 0 && (
          <div className="flex items-center gap-2 text-xs">
            <Bot className="h-4 w-4 text-cyan-400" />
            <select
              value={selectedJobId || ""}
              onChange={(e) => {
                const id = e.target.value;
                setSelectedJobId(id);
                if (id) void loadJobDetail(id);
              }}
              className="rounded-xl border border-cyan-500/30 bg-cosmos-900 px-3 py-2 text-white"
            >
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title} ({j.mode})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {!jobDetail ? (
        <GlassCard>
          <p className="text-xs text-slate-400">
            No analysis jobs found yet. Upload imagery via{" "}
            <Link href="/uav" className="text-cyan-300 underline">
              UAV Analysis
            </Link>{" "}
            or{" "}
            <Link href="/satellite" className="text-cyan-300 underline">
              Satellite Analysis
            </Link>{" "}
            to inspect the 8-agent execution trace.
          </p>
        </GlassCard>
      ) : (
        <AgentPipelineView
          jobId={jobDetail.job.id}
          mode={jobDetail.job.mode}
          hitlStatus={jobDetail.job.hitl_status}
          agents={jobDetail.agents}
          summary={parsedSummary}
          onDecisionSuccess={() => void loadJobDetail(jobDetail.job.id)}
        />
      )}
    </div>
  );
}

export default function AgentsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-cyan-300">Loading...</div>}>
      <AgentsContent />
    </Suspense>
  );
}
