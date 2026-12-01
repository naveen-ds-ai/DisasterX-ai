"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { AlertTriangle, BarChart3, Bot, Layers } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassCard";
import { StatusBadge } from "@/components/ui/StatusBadge";

const DetectionBarChart = dynamic(
  () => import("@/components/charts/TelemetryCharts").then((m) => m.DetectionBarChart),
  { ssr: false, loading: () => <div className="h-48 animate-pulse rounded-xl bg-cosmos-900" /> }
);

interface DashboardResponse {
  authenticated: boolean;
  hasRealAnalysis: boolean;
  isSampleData: boolean;
  kpis: {
    totalDetections: number;
    affectedBuildings: number;
    identifiedPeople: number;
    detectedVehicles: number;
    floodedRegions: number;
    blockedRoads: number;
    estimatedAffectedAreaSqKm: number;
    jobsCount: number;
  };
  classDistribution: Array<{ objectClass: string; count: number; avgConfidence: number }>;
  agentStatuses: Array<{ agent_name: string; step_order: number; status: string }>;
  recentJobs: Array<{
    id: string;
    title: string;
    sourceType: string;
    mode: string;
    status: string;
    hitlStatus: string;
    createdAt: string;
  }>;
  samplePreviewNote?: string;
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/dashboard")
      .then((r) => r.json())
      .then((d: DashboardResponse) => setData(d))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="p-8 text-center text-sm text-cyan-300">Loading telemetry dashboard...</div>;
  }

  const kpis = data?.kpis;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Live Assessment Dashboard</h1>
          <p className="text-xs text-slate-400">
            Real-time database telemetry across satellite, UAV, and multi-agent assessments.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {data?.isSampleData && <StatusBadge label="Sample Data / Demo Mode" tone="amber" />}
          {data?.hasRealAnalysis && !data.isSampleData && (
            <StatusBadge label="Live Analysis Telemetry" tone="emerald" />
          )}
        </div>
      </div>

      {(!data?.hasRealAnalysis || data?.isSampleData) && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <strong>Data Integrity Notice:</strong>{" "}
            {data?.samplePreviewNote ||
              "Numbers shown come exclusively from completed pipeline records in SQLite (currently running in DEMO MODE if no external CV key is configured)."}
          </div>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <GlassCard className="p-4">
          <div className="font-mono text-[11px] uppercase text-slate-400">Total Detected Objects</div>
          <div className="mt-1 text-2xl font-bold text-cyan-300">{kpis?.totalDetections ?? 0}</div>
        </GlassCard>
        <GlassCard className="p-4">
          <div className="font-mono text-[11px] uppercase text-slate-400">Affected Buildings</div>
          <div className="mt-1 text-2xl font-bold text-amber-300">{kpis?.affectedBuildings ?? 0}</div>
        </GlassCard>
        <GlassCard className="p-4">
          <div className="font-mono text-[11px] uppercase text-slate-400">Identified People</div>
          <div className="mt-1 text-2xl font-bold text-rose-300">{kpis?.identifiedPeople ?? 0}</div>
        </GlassCard>
        <GlassCard className="p-4">
          <div className="font-mono text-[11px] uppercase text-slate-400">
            Estimated Flood / Impact Area
          </div>
          <div className="mt-1 text-2xl font-bold text-sky-300">
            {kpis?.estimatedAffectedAreaSqKm ?? 0} <span className="text-xs font-normal">km²</span>
          </div>
        </GlassCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <GlassCard
          className="lg:col-span-7"
          title="Detection Class Breakdown"
          subtitle="Counts and average model confidence across analyzed imagery"
          rightSlot={<BarChart3 className="h-4 w-4 text-cyan-400" />}
        >
          <DetectionBarChart data={data?.classDistribution || []} />
        </GlassCard>

        <GlassCard
          className="lg:col-span-5"
          title="Latest 8-Agent Execution Status"
          subtitle="Orchestration pipeline & HITL review state"
          rightSlot={<Bot className="h-4 w-4 text-cyan-400" />}
        >
          {!data?.agentStatuses?.length ? (
            <div className="text-xs text-slate-400">
              No agent executions recorded yet.{" "}
              <Link href="/uav" className="text-cyan-300 underline">
                Upload UAV/Satellite media
              </Link>{" "}
              to trigger the 8-agent pipeline.
            </div>
          ) : (
            <div className="space-y-2">
              {data.agentStatuses.map((a) => (
                <div
                  key={a.step_order}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-cosmos-950/60 px-3 py-2 text-xs"
                >
                  <span className="text-slate-200">
                    {a.step_order}. {a.agent_name}
                  </span>
                  <StatusBadge
                    label={a.status}
                    tone={
                      a.status === "completed" || a.status === "approved"
                        ? "emerald"
                        : a.status === "awaiting_approval"
                        ? "amber"
                        : "cyan"
                    }
                  />
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      </div>

      <GlassCard
        title="Recent Analysis Missions"
        subtitle="Click any mission to inspect agents, geospatial map, or export reports"
        rightSlot={<Layers className="h-4 w-4 text-cyan-400" />}
      >
        {!data?.recentJobs?.length ? (
          <div className="text-xs text-slate-400">
            No missions logged yet.{" "}
            <Link href="/login" className="text-cyan-300 underline">
              Sign in
            </Link>{" "}
            and submit satellite or UAV media.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 font-mono text-[11px] uppercase text-cyan-300">
                <tr>
                  <th className="py-2 pr-3">Mission</th>
                  <th className="py-2 pr-3">Source</th>
                  <th className="py-2 pr-3">Mode</th>
                  <th className="py-2 pr-3">HITL Gate</th>
                  <th className="py-2 pr-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {data.recentJobs.map((j) => (
                  <tr key={j.id}>
                    <td className="py-2.5 pr-3 font-medium text-white">{j.title}</td>
                    <td className="py-2.5 pr-3 font-mono text-slate-300">{j.sourceType}</td>
                    <td className="py-2.5 pr-3">
                      <StatusBadge
                        label={j.mode}
                        tone={j.mode === "LIVE_INFERENCE" ? "emerald" : "amber"}
                      />
                    </td>
                    <td className="py-2.5 pr-3">
                      <StatusBadge
                        label={j.hitlStatus}
                        tone={
                          j.hitlStatus === "approved"
                            ? "emerald"
                            : j.hitlStatus === "rejected"
                            ? "rose"
                            : "amber"
                        }
                      />
                    </td>
                    <td className="py-2.5 pr-3 flex gap-2">
                      <Link href={`/agents?jobId=${j.id}`} className="text-cyan-300 hover:underline">
                        Agents
                      </Link>
                      <Link href={`/map?jobId=${j.id}`} className="text-cyan-300 hover:underline">
                        Map
                      </Link>
                      <Link href={`/reports?jobId=${j.id}`} className="text-cyan-300 hover:underline">
                        Reports
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>
    </div>
  );
}
