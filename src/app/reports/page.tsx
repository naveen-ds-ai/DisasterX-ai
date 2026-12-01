"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FileDown, FileSpreadsheet, FileJson } from "lucide-react";
import { apiFetch } from "@/lib/client-api";
import { useAuth } from "@/components/auth/AuthContext";
import { GlassCard } from "@/components/ui/GlassCard";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface JobRow {
  id: string;
  title: string;
  source_type: string;
  filename: string;
  mode: "LIVE_INFERENCE" | "DEMO_MODE";
  hitl_status: string;
  created_at: string;
}

function ReportsContent() {
  const { user, loading } = useAuth();
  const searchParams = useSearchParams();
  const highlightedJobId = searchParams.get("jobId");
  const [jobs, setJobs] = useState<JobRow[]>([]);

  useEffect(() => {
    if (!user) return;
    apiFetch<{ jobs: JobRow[] }>("/api/analyze/jobs")
      .then((res) => setJobs(res.jobs || []))
      .catch(() => {});
  }, [user]);

  if (loading) {
    return <div className="p-8 text-center text-xs text-cyan-300">Loading reports...</div>;
  }

  if (!user) {
    return (
      <GlassCard title="Automated Assessment Reports" subtitle="Sign in required">
        <p className="text-xs text-slate-300">
          Please{" "}
          <Link href="/login" className="text-cyan-300 underline">
            sign in
          </Link>{" "}
          to generate and download PDF, CSV, and GeoJSON reports for your missions.
        </p>
      </GlassCard>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Automated Disaster Assessment Reports</h1>
        <p className="text-xs text-slate-400">
          Every exported report explicitly distinguishes between{" "}
          <strong className="text-cyan-300">Observed Data</strong>,{" "}
          <strong className="text-amber-300">Estimated Values</strong>, and{" "}
          <strong className="text-emerald-300">AI Recommendations</strong>.
        </p>
      </div>

      {jobs.length === 0 ? (
        <GlassCard>
          <p className="text-xs text-slate-400">
            No completed assessments available yet. Run an analysis on{" "}
            <Link href="/uav" className="text-cyan-300 underline">
              UAV Analysis
            </Link>{" "}
            or{" "}
            <Link href="/satellite" className="text-cyan-300 underline">
              Satellite Analysis
            </Link>{" "}
            first.
          </p>
        </GlassCard>
      ) : (
        <div className="grid gap-4">
          {jobs.map((j) => (
            <GlassCard
              key={j.id}
              className={highlightedJobId === j.id ? "border-cyan-400/70" : ""}
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-white">{j.title}</span>
                    <StatusBadge
                      label={j.mode}
                      tone={j.mode === "LIVE_INFERENCE" ? "emerald" : "amber"}
                    />
                    <StatusBadge
                      label={`HITL: ${j.hitl_status}`}
                      tone={j.hitl_status === "approved" ? "emerald" : "amber"}
                    />
                  </div>
                  <div className="font-mono text-[11px] text-slate-400">
                    File: {j.filename} ({j.source_type}) | {new Date(j.created_at).toLocaleString()}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 text-xs">
                  <a
                    href={`/api/reports/export?jobId=${encodeURIComponent(j.id)}&format=pdf`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500/20 border border-cyan-400/40 px-3 py-2 font-semibold text-cyan-200 hover:bg-cyan-500/30"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    PDF Report
                  </a>
                  <a
                    href={`/api/reports/export?jobId=${encodeURIComponent(j.id)}&format=csv`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-cosmos-950 px-3 py-2 font-semibold text-slate-200 hover:border-cyan-400/40"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    CSV Records
                  </a>
                  <a
                    href={`/api/reports/export?jobId=${encodeURIComponent(j.id)}&format=geojson`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-cosmos-950 px-3 py-2 font-semibold text-slate-200 hover:border-cyan-400/40"
                  >
                    <FileJson className="h-3.5 w-3.5" />
                    GeoJSON
                  </a>
                </div>
              </div>
            </GlassCard>
          ))}
        </div>
      )}
    </div>
  );
}

export default function ReportsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-cyan-300">Loading...</div>}>
      <ReportsContent />
    </Suspense>
  );
}
