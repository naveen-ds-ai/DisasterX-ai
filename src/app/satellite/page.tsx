"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Satellite, Search, UploadCloud, GitCompare } from "lucide-react";
import { apiFetch, waitForAnalysisJob } from "@/lib/client-api";
import { useAuth } from "@/components/auth/AuthContext";
import { GlassCard } from "@/components/ui/GlassCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { BeforeAfterSwipe } from "@/components/map/BeforeAfterSwipe";

interface ProviderInfo {
  id: string;
  name: string;
  modality: string;
  connectionStatus: "connected" | "configured" | "not_configured";
  endpoint: string;
  note: string;
}

interface StacScene {
  id: string;
  collection: string;
  datetime: string;
  cloudCover: number | null;
  bbox: number[] | null;
  assetPreviewUrl: string | null;
}

export default function SatellitePage() {
  const { user } = useAuth();
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [bboxText, setBboxText] = useState("80.15, 13.00, 80.35, 13.18");
  const [maxCloud, setMaxCloud] = useState(30);
  const [collection, setCollection] = useState("sentinel-2-l2a");
  const [stacResults, setStacResults] = useState<StacScene[]>([]);
  const [stacMsg, setStacMsg] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);

  // GeoTIFF / satellite upload state
  const [satTitle, setSatTitle] = useState("Sentinel Coastal Flood Assessment");
  const [satFile, setSatFile] = useState<File | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeResult, setAnalyzeResult] = useState<Record<string, unknown> | null>(null);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);

  // Temporal before/after comparison
  const [beforeFile, setBeforeFile] = useState<File | null>(null);
  const [afterFile, setAfterFile] = useState<File | null>(null);
  const [beforePreview, setBeforePreview] = useState<string | null>(null);
  const [afterPreview, setAfterPreview] = useState<string | null>(null);
  const [compareResult, setCompareResult] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    fetch("/api/satellite/search")
      .then((r) => r.json())
      .then((d: { providers: ProviderInfo[] }) => setProviders(d.providers || []))
      .catch(() => {});
  }, []);

  const handleStacSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearching(true);
    setStacMsg(null);
    try {
      const nums = bboxText.split(",").map((s) => Number(s.trim()));
      if (nums.length !== 4 || nums.some((n) => !Number.isFinite(n))) {
        throw new Error("Bounding box must be 4 comma-separated numbers: minLon, minLat, maxLon, maxLat");
      }
      const res = await apiFetch<{
        results: StacScene[];
        message: string;
      }>("/api/satellite/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bbox: nums,
          collections: [collection],
          maxCloudCover: maxCloud,
        }),
      });
      setStacResults(res.results || []);
      setStacMsg(res.message);
    } catch (err) {
      setStacMsg(err instanceof Error ? err.message : "STAC query failed.");
    } finally {
      setSearching(false);
    }
  };

  const handleAnalyzeSatellite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!satFile) return;
    setAnalyzing(true);
    setAnalyzeError(null);
    setAnalyzeResult(null);
    try {
      const fd = new FormData();
      fd.append("title", satTitle);
      fd.append("sourceType", "satellite");
      fd.append("file", satFile);
      const res = await apiFetch<Record<string, unknown>>("/api/analyze", {
        method: "POST",
        body: fd,
      });
      if (typeof res.jobId !== "string") throw new Error("Analysis job was not created.");
      const result = await waitForAnalysisJob(res.jobId);
      setAnalyzeResult({
        ...res,
        status: result.job.status,
        mode: result.job.mode,
        detections: result.detections.length,
      });
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : "Satellite upload failed.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleTemporalCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!beforeFile || !afterFile) return;
    setAnalyzeError(null);
    try {
      const fd = new FormData();
      fd.append("before", beforeFile);
      fd.append("after", afterFile);
      fd.append("cloudCover", String(maxCloud));
      const res = await apiFetch<Record<string, unknown>>("/api/satellite/compare", {
        method: "POST",
        body: fd,
      });
      setCompareResult(res);
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : "Comparison failed.");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Satellite Earth Observation &amp; Change Analysis</h1>
        <p className="text-xs text-slate-400">
          Sentinel-1 SAR, Sentinel-2 optical, ISRO Bhuvan connector status, STAC scene discovery,
          GeoTIFF parsing, and multi-temporal before/after comparison.
        </p>
      </div>

      {/* Honest Provider Connection Status */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {providers.map((p) => (
          <GlassCard key={p.id} className="p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="text-sm font-semibold text-white">{p.name}</div>
              <StatusBadge
                label={p.connectionStatus.replace("_", " ")}
                tone={
                  p.connectionStatus === "connected"
                    ? "emerald"
                    : p.connectionStatus === "configured"
                    ? "cyan"
                    : "amber"
                }
              />
            </div>
            <div className="mt-1.5 text-[11px] text-cyan-300">{p.modality}</div>
            <p className="mt-2 text-xs text-slate-400">{p.note}</p>
          </GlassCard>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* STAC Scene Search */}
        <GlassCard
          title="STAC Satellite Scene Discovery"
          subtitle="Queries configured Earth Search STAC endpoint without fabricating synthetic passes"
          rightSlot={<Search className="h-4 w-4 text-cyan-400" />}
        >
          <form onSubmit={handleStacSearch} className="space-y-3 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-slate-300">AOI Bounding Box (WGS84)</label>
                <input
                  type="text"
                  value={bboxText}
                  onChange={(e) => setBboxText(e.target.value)}
                  className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 font-mono text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-300">Collection &amp; Max Cloud %</label>
                <div className="flex gap-2">
                  <select
                    value={collection}
                    onChange={(e) => setCollection(e.target.value)}
                    className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-2.5 py-2 text-white"
                  >
                    <option value="sentinel-2-l2a">Sentinel-2 L2A (Optical)</option>
                    <option value="sentinel-1-grd">Sentinel-1 GRD (SAR)</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={maxCloud}
                    onChange={(e) => setMaxCloud(Number(e.target.value))}
                    className="w-20 rounded-lg border border-cyan-500/25 bg-cosmos-950 px-2 py-2 text-white"
                  />
                </div>
              </div>
            </div>
            <button
              type="submit"
              disabled={searching}
              className="inline-flex items-center gap-2 rounded-xl bg-cyan-500/20 border border-cyan-400/40 px-4 py-2 font-semibold text-cyan-200 hover:bg-cyan-500/30"
            >
              <Satellite className="h-4 w-4" />
              {searching ? "Querying STAC..." : "Search Satellite Passes"}
            </button>
            {stacMsg && <div className="text-slate-300">{stacMsg}</div>}
          </form>

          {stacResults.length > 0 && (
            <div className="mt-4 max-h-56 space-y-2 overflow-auto">
              {stacResults.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-cosmos-950/70 p-2.5 text-xs"
                >
                  <div>
                    <div className="font-mono text-cyan-200">{s.id}</div>
                    <div className="text-[11px] text-slate-400">
                      {s.collection} | {s.datetime} | Cloud:{" "}
                      {s.cloudCover !== null ? `${s.cloudCover.toFixed(1)}%` : "N/A (SAR)"}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>

        {/* Satellite GeoTIFF / Image Upload */}
        <GlassCard
          title="Upload GeoTIFF / Satellite Imagery"
          subtitle="Extracts affine spatial bounds, triggers CV detection, georeferencing & 8-agent pipeline"
          rightSlot={<UploadCloud className="h-4 w-4 text-cyan-400" />}
        >
          {!user ? (
            <div className="text-xs text-slate-300">
              <Link href="/login" className="text-cyan-300 underline">
                Sign in
              </Link>{" "}
              to upload GeoTIFF/satellite imagery for pipeline assessment.
            </div>
          ) : (
            <form onSubmit={handleAnalyzeSatellite} className="space-y-3 text-xs">
              <input
                type="text"
                value={satTitle}
                onChange={(e) => setSatTitle(e.target.value)}
                placeholder="Assessment title"
                className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
              />
              <input
                type="file"
                accept=".tif,.tiff,.png,.jpg,.jpeg,.webp"
                onChange={(e) => setSatFile(e.target.files?.[0] || null)}
                className="w-full rounded-lg border border-dashed border-cyan-500/35 bg-cosmos-950/70 p-3 text-slate-300"
              />
              <button
                type="submit"
                disabled={!satFile || analyzing}
                className="rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2 font-semibold text-white disabled:opacity-50"
              >
                {analyzing ? "Running GeoTIFF & Agent Pipeline..." : "Analyze Satellite Raster"}
              </button>
            </form>
          )}
          {analyzeError && (
            <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/15 p-2.5 text-xs text-rose-200">
              {analyzeError}
            </div>
          )}
          {analyzeResult && (
            <div className="mt-3 rounded-lg border border-emerald-400/40 bg-emerald-500/10 p-3 text-xs space-y-1">
              <div className="font-semibold text-emerald-200">
                Analysis Completed (Job: {String(analyzeResult.jobId)})
              </div>
              <div className="flex flex-wrap gap-3 pt-1">
                <Link
                  href={`/agents?jobId=${String(analyzeResult.jobId)}`}
                  className="text-cyan-300 underline"
                >
                  Inspect 8 AI Agents
                </Link>
                <Link
                  href={`/map?jobId=${String(analyzeResult.jobId)}`}
                  className="text-cyan-300 underline"
                >
                  View on Disaster Map
                </Link>
                <Link
                  href={`/reports?jobId=${String(analyzeResult.jobId)}`}
                  className="text-cyan-300 underline"
                >
                  Download PDF / GeoJSON
                </Link>
              </div>
            </div>
          )}
        </GlassCard>
      </div>

      {/* Multi-Temporal Before/After Comparison */}
      <GlassCard
        title="Multi-Temporal Before & After Comparison"
        subtitle="Compare pre-event and post-event rasters with cloud-aware SAR/optical guidance"
        rightSlot={<GitCompare className="h-4 w-4 text-cyan-400" />}
      >
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-3 text-xs">
            <form onSubmit={handleTemporalCompare} className="space-y-3">
              <div>
                <label className="mb-1 block text-slate-300">Before Image / GeoTIFF</label>
                <input
                  type="file"
                  accept=".tif,.tiff,.png,.jpg,.jpeg"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setBeforeFile(f);
                    if (f && f.type.startsWith("image/") && f.type !== "image/tiff") {
                      setBeforePreview(URL.createObjectURL(f));
                    }
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-cosmos-950 p-2 text-slate-300"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-300">After Image / GeoTIFF</label>
                <input
                  type="file"
                  accept=".tif,.tiff,.png,.jpg,.jpeg"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setAfterFile(f);
                    if (f && f.type.startsWith("image/") && f.type !== "image/tiff") {
                      setAfterPreview(URL.createObjectURL(f));
                    }
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-cosmos-950 p-2 text-slate-300"
                />
              </div>
              <button
                type="submit"
                disabled={!user || !beforeFile || !afterFile}
                className="rounded-xl border border-cyan-400/40 bg-cyan-500/20 px-4 py-2 font-semibold text-cyan-200 disabled:opacity-50"
              >
                Compute Radiometric &amp; Flood Change
              </button>
            </form>
            {compareResult && (
              <pre className="max-h-48 overflow-auto rounded-lg border border-slate-800 bg-black/50 p-2.5 font-mono text-[11px] text-cyan-200">
                {JSON.stringify(compareResult, null, 2)}
              </pre>
            )}
          </div>
          <div className="lg:col-span-7">
            <BeforeAfterSwipe beforeSrc={beforePreview} afterSrc={afterPreview} />
          </div>
        </div>
      </GlassCard>
    </div>
  );
}
