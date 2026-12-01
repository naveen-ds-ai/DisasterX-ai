"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Bot,
  Compass,
  FileDown,
  Globe2,
  Radar,
  Satellite,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { GlassCard } from "@/components/ui/GlassCard";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface HealthPayload {
  status: string;
  database: { connected: boolean; engine: string };
  ffmpeg: { available: boolean; version: string | null };
  inferenceMode: string;
  secretStorage: string;
}

export default function HomePage() {
  const [health, setHealth] = useState<HealthPayload | null>(null);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((d: HealthPayload) => setHealth(d))
      .catch(() => setHealth(null));
  }, []);

  const capabilities = [
    {
      icon: Satellite,
      title: "Satellite Imagery Assessment",
      desc: "Search public STAC catalogs, inspect satellite metadata, upload GeoTIFF imagery, and compare available scenes. Credentialed Sentinel/Bhuvan acquisition is not enabled.",
      href: "/satellite",
    },
    {
      icon: Radar,
      title: "UAV Imagery & Video CV Pipeline",
      desc: "EXIF/XMP GPS & gimbal attitude extraction, FFmpeg video frame extraction, and 7-class disaster detection.",
      href: "/uav",
    },
    {
      icon: Bot,
      title: "8-Agent AI Orchestrator + HITL",
      desc: "Coordinated Detection, Geospatial, Damage, Risk, Resource, Response & Report agents with mandatory human approval.",
      href: "/agents",
    },
    {
      icon: Globe2,
      title: "Interactive Geospatial Command Map",
      desc: "Open-source Leaflet map with layer toggles, bounding footprints, search, coordinate readout, and before/after swipe.",
      href: "/map",
    },
    {
      icon: FileDown,
      title: "Auditable PDF, CSV & GeoJSON Reports",
      desc: "Automated exports separating Observed Data, Estimated Values, and AI Recommendations with explicit accuracy status.",
      href: "/reports",
    },
    {
      icon: ShieldCheck,
      title: "Defense-in-Depth Security",
      desc: "HTTP-only session cookies, RBAC, CSRF protection, magic-byte upload inspection, rate limiting, and audit logs.",
      href: "/about",
    },
  ];

  return (
    <div className="space-y-10">
      {/* Cosmic Hero */}
      <section className="satellite-hero cosmic-glass relative overflow-hidden rounded-3xl p-8 md:p-12">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full border border-cyan-400/20 bg-cyan-500/5 blur-2xl" />
        <div className="pointer-events-none absolute right-10 top-10 hidden h-56 w-56 animate-orbit-slow rounded-full border border-dashed border-cyan-400/25 lg:block" />

        <div className="relative z-10 max-w-3xl space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge label="Orbital & UAV Intelligence" tone="cyan" />
            <StatusBadge
              label={
                health?.inferenceMode === "CONFIGURED"
                  ? "CV Inference Configured"
                  : "DEMO MODE (No External CV Key)"
              }
              tone={health?.inferenceMode === "CONFIGURED" ? "emerald" : "amber"}
            />
          </div>

          <h1 className="text-3xl font-bold tracking-tight text-white sm:text-5xl">
            Agentic AI Disaster Assessment &amp;{" "}
            <span className="bg-gradient-to-r from-cyan-300 via-sky-400 to-blue-500 bg-clip-text text-transparent">
              Human-Approved Response
            </span>
          </h1>

          <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
            DisasterX AI fuses satellite earth observation, drone imagery and video, computer vision,
            and georeferencing intelligence across an 8-agent orchestration pipeline—delivering
            explainable situational awareness with strict data honesty and human-in-the-loop safety.
          </p>

          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/uav"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-[0_0_25px_rgba(6,182,212,0.4)] hover:brightness-110"
            >
              <Sparkles className="h-4 w-4" />
              Analyze UAV / Satellite Media
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/40 bg-cosmos-900/80 px-5 py-2.5 text-sm font-semibold text-cyan-200 hover:bg-cosmos-800"
            >
              <Activity className="h-4 w-4" />
              Open Live Dashboard
            </Link>
            <Link
              href="/map"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-cosmos-950/80 px-5 py-2.5 text-sm font-semibold text-slate-200 hover:border-cyan-400/40"
            >
              <Compass className="h-4 w-4" />
              Disaster Map
            </Link>
          </div>
        </div>
        <p className="absolute bottom-3 right-4 z-10 text-[10px] text-slate-300">
          Satellite imagery © Esri and contributors · Basemap imagery is not a live feed
        </p>
      </section>

      {/* Live System Telemetry Bar */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <GlassCard className="p-4">
          <div className="font-mono text-[11px] uppercase text-slate-400">Database Engine</div>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-lg font-bold text-white">
              {health?.database.engine || "Checking"}
            </span>
            <StatusBadge
              label={health?.database.connected ? "Healthy" : "Checking"}
              tone={health?.database.connected ? "emerald" : "slate"}
            />
          </div>
        </GlassCard>
        <GlassCard className="p-4">
          <div className="font-mono text-[11px] uppercase text-slate-400">Video Frame Pipeline</div>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-lg font-bold text-white">FFmpeg Extractor</span>
            <StatusBadge
              label={health?.ffmpeg.available ? "Ready" : "Unavailable"}
              tone={health?.ffmpeg.available ? "emerald" : "amber"}
            />
          </div>
        </GlassCard>
        <GlassCard className="p-4">
          <div className="font-mono text-[11px] uppercase text-slate-400">CV Inference Mode</div>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-lg font-bold text-white">
              {health?.inferenceMode === "CONFIGURED" ? "External API" : "Demo Fallback"}
            </span>
            <StatusBadge
              label={health?.inferenceMode === "CONFIGURED" ? "Configured" : "DEMO MODE"}
              tone={health?.inferenceMode === "CONFIGURED" ? "emerald" : "amber"}
            />
          </div>
        </GlassCard>
        <GlassCard className="p-4">
          <div className="font-mono text-[11px] uppercase text-slate-400">HITL Governance</div>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-lg font-bold text-white">8-Agent Gate</span>
            <StatusBadge label="Enforced" tone="cyan" />
          </div>
        </GlassCard>
      </div>

      {/* Capabilities Grid */}
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {capabilities.map((cap) => {
          const Icon = cap.icon;
          return (
            <Link
              key={cap.title}
              href={cap.href}
              className="cosmic-glass group rounded-2xl p-5 transition-transform hover:-translate-y-0.5 hover:border-cyan-400/50"
            >
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-500/10 text-cyan-300 group-hover:bg-cyan-500/20">
                <Icon className="h-5 w-5" />
              </div>
              <h3 className="text-base font-semibold text-white group-hover:text-cyan-200">
                {cap.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{cap.desc}</p>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
