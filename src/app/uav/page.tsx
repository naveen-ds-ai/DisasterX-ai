"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Film, Radio, UploadCloud } from "lucide-react";
import { apiFetch, waitForAnalysisJob } from "@/lib/client-api";
import { useAuth } from "@/components/auth/AuthContext";
import { GlassCard } from "@/components/ui/GlassCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { VirtualTable } from "@/components/ui/VirtualTable";

interface StreamProbe {
  configured: boolean;
  connectionStatus: "connected" | "offline" | "not_configured";
  ffmpeg: { available: boolean; version: string | null };
  message: string;
}

interface DetectionRow {
  id: string;
  object_class: string;
  confidence: number;
  severity: string;
  frame_index: number;
  lat: number | null;
  lon: number | null;
  accuracy_status: string;
}

export default function UavAnalysisPage() {
  const { user } = useAuth();
  const [streamProbe, setStreamProbe] = useState<StreamProbe | null>(null);
  const [title, setTitle] = useState("UAV Corridor Reconnaissance");
  const [sourceType, setSourceType] = useState<"uav_image" | "uav_video">("uav_image");
  const [intervalSec, setIntervalSec] = useState(2);
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<string | null>(null);
  const [mode, setMode] = useState<string | null>(null);
  const [limitations, setLimitations] = useState<string | null>(null);
  const [metadata, setMetadata] = useState<Record<string, unknown> | null>(null);
  const [detections, setDetections] = useState<DetectionRow[]>([]);

  useEffect(() => {
    fetch("/api/uav/stream")
      .then((r) => r.json())
      .then((d: StreamProbe) => setStreamProbe(d))
      .catch(() => {});
  }, []);

  const submitAnalysis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setSubmitting(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("title", title);
      fd.append("sourceType", sourceType);
      fd.append("frameIntervalSec", String(intervalSec));
      fd.append("file", file);

      const res = await apiFetch<{
        jobId: string;
        mode: string;
        limitations: string | null;
        metadata: Record<string, unknown>;
        status?: string;
      }>("/api/analyze", {
        method: "POST",
        body: fd,
      });

      setJobId(res.jobId);
      setJobStatus(res.status || "processing");
      if (res.status === "queued" || res.status === "processing") {
        const details = await waitForAnalysisJob(res.jobId, setJobStatus);
        const summary = JSON.parse(details.job.summary_json) as { limitations?: string | null };
        setMode(details.job.mode);
        setLimitations(summary.limitations || null);
        setMetadata(JSON.parse(details.job.metadata_json) as Record<string, unknown>);
        setDetections(details.detections);
      } else {
        setMode(res.mode);
        setLimitations(res.limitations);
        setMetadata(res.metadata);
        const details = await apiFetch<{ detections: DetectionRow[] }>(
          `/api/analyze/jobs?jobId=${encodeURIComponent(res.jobId)}`
        );
        setDetections(details.detections || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">UAV / Drone Imagery &amp; Video Analysis</h1>
          <p className="text-xs text-slate-400">
            Upload drone imagery or recorded video, extract EXIF/XMP GPS &amp; gimbal attitude,
            sample video frames via FFmpeg, and georeference detections.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge
            label={`UAV Stream: ${streamProbe?.connectionStatus || "checking"}`}
            tone={
              streamProbe?.connectionStatus === "connected"
                ? "emerald"
                : streamProbe?.connectionStatus === "offline"
                ? "rose"
                : "amber"
            }
          />
          <StatusBadge
            label={streamProbe?.ffmpeg.available ? "FFmpeg Ready" : "FFmpeg Unavailable"}
            tone={streamProbe?.ffmpeg.available ? "cyan" : "amber"}
          />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <GlassCard
          className="lg:col-span-5"
          title="Upload Drone Media"
          subtitle="Magic-byte verified upload with configurable video frame extraction interval"
          rightSlot={<UploadCloud className="h-4 w-4 text-cyan-400" />}
        >
          {!user ? (
            <div className="text-xs text-slate-300">
              Please{" "}
              <Link href="/login" className="text-cyan-300 underline">
                sign in
              </Link>{" "}
              to run authenticated UAV ingestion and multi-agent analysis.
            </div>
          ) : (
            <form onSubmit={submitAnalysis} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block text-slate-300">Mission Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-slate-300">Media Type</label>
                  <select
                    value={sourceType}
                    onChange={(e) => setSourceType(e.target.value as "uav_image" | "uav_video")}
                    className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-2.5 py-2 text-white"
                  >
                    <option value="uav_image">UAV Still Image</option>
                    <option value="uav_video">UAV Video (MP4/MOV/WebM)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-slate-300">Frame Interval (sec)</label>
                  <input
                    type="number"
                    min={0.5}
                    max={30}
                    step={0.5}
                    value={intervalSec}
                    onChange={(e) => setIntervalSec(Number(e.target.value))}
                    disabled={sourceType !== "uav_video"}
                    className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white disabled:opacity-50"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-slate-300">Select Drone Image or Video</label>
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,.tif,.tiff,.mp4,.mov,.webm"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  className="w-full rounded-lg border border-dashed border-cyan-500/35 bg-cosmos-950/70 p-3 text-slate-300"
                />
              </div>

              <button
                type="submit"
                disabled={!file || submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 py-2.5 font-semibold text-white hover:brightness-110 disabled:opacity-50"
              >
                <Film className="h-4 w-4" />
                {submitting
                  ? `Analysis ${jobStatus || "processing"}…`
                  : "Run UAV Assessment"}
              </button>
            </form>
          )}

          {error && (
            <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/15 p-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="mt-4 rounded-xl border border-slate-800 bg-cosmos-950/70 p-3 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-cyan-300">
              <Radio className="h-3.5 w-3.5" />
              Live Stream Endpoint Status
            </div>
            <p className="mt-1 text-slate-400">
              {streamProbe?.message || "Checking UAV stream configuration..."}
            </p>
          </div>
        </GlassCard>

        <GlassCard
          className="lg:col-span-7"
          title="Extracted Telemetry & Detections"
          subtitle="EXIF/XMP GPS coordinates, georeferencing accuracy status, and bounding detections"
          rightSlot={
            mode && (
              <StatusBadge
                label={mode}
                tone={mode === "LIVE_INFERENCE" ? "emerald" : "amber"}
              />
            )
          }
        >
          {limitations && (
            <div className="mb-3 rounded-lg border border-amber-400/40 bg-amber-500/10 p-3 text-xs text-amber-200">
              {limitations}
            </div>
          )}

          {metadata && (
            <pre className="mb-4 max-h-40 overflow-auto rounded-lg border border-slate-800 bg-black/45 p-3 font-mono text-[11px] text-cyan-200">
              {JSON.stringify(metadata, null, 2)}
            </pre>
          )}

          <VirtualTable
            rows={detections}
            columns={[
              { key: "class", header: "Class", render: (r) => r.object_class },
              {
                key: "conf",
                header: "Conf",
                render: (r) => `${(r.confidence * 100).toFixed(0)}%`,
              },
              { key: "sev", header: "Severity", render: (r) => r.severity },
              {
                key: "coords",
                header: "Lat / Lon",
                render: (r) =>
                  r.lat !== null && r.lon !== null
                    ? `${r.lat.toFixed(5)}, ${r.lon.toFixed(5)}`
                    : "Uncalibrated",
              },
              { key: "acc", header: "Accuracy Status", render: (r) => r.accuracy_status },
            ]}
            emptyText="Upload a drone image or video to inspect extracted detections and georeferencing."
          />

          {jobId && (
            <div className="mt-4 flex flex-wrap gap-3 text-xs">
              <Link href={`/agents?jobId=${jobId}`} className="text-cyan-300 underline">
                Open 8-Agent Pipeline &amp; HITL Approval →
              </Link>
              <Link href={`/map?jobId=${jobId}`} className="text-cyan-300 underline">
                Inspect on Disaster Map →
              </Link>
              <Link href={`/reports?jobId=${jobId}`} className="text-cyan-300 underline">
                Export PDF / CSV / GeoJSON →
              </Link>
            </div>
          )}
        </GlassCard>
      </div>
    </div>
  );
}
