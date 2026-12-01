"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { MapDetection, MapResource } from "@/components/map/DisasterMapClient";
import { BeforeAfterSwipe } from "@/components/map/BeforeAfterSwipe";

const DisasterMapClient = dynamic(
  () => import("@/components/map/DisasterMapClient"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[580px] items-center justify-center rounded-2xl border border-cyan-500/20 bg-cosmos-900 text-xs text-cyan-300">
        Initializing open-source geospatial map engine...
      </div>
    ),
  }
);

function MapContent() {
  const searchParams = useSearchParams();
  const jobId = searchParams.get("jobId");

  const [resources, setResources] = useState<MapResource[]>([]);
  const [detections, setDetections] = useState<MapDetection[]>([]);
  const [tileUrl, setTileUrl] = useState(
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
  );
  const [attribution, setAttribution] = useState(
    "Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community"
  );
  const [provider, setProvider] = useState("esri-world-imagery");
  const [showSwipe, setShowSwipe] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const refreshMapData = useCallback(async (manual = false) => {
    const qs = jobId ? `?jobId=${encodeURIComponent(jobId)}` : "";
    if (manual) setRefreshing(true);
    try {
      const response = await fetch(`/api/map/layers${qs}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Map data refresh failed.");
      const data = (await response.json()) as {
        mapConfig: { provider: string; tileUrl: string; attribution: string };
        resources: MapResource[];
        detections: MapDetection[];
      };
      setResources(data.resources || []);
      setDetections(data.detections || []);
      if (data.mapConfig?.tileUrl) setTileUrl(data.mapConfig.tileUrl);
      if (data.mapConfig?.provider) setProvider(data.mapConfig.provider);
      if (data.mapConfig?.attribution) setAttribution(data.mapConfig.attribution);
      setLastUpdated(new Date().toISOString());
      setSyncError(null);
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : "Map data refresh failed.");
    } finally {
      if (manual) setRefreshing(false);
    }
  }, [jobId]);

  useEffect(() => {
    // State updates happen after the asynchronous map-layer request completes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refreshMapData();
    const timer = window.setInterval(() => void refreshMapData(), 30_000);
    return () => window.clearInterval(timer);
  }, [refreshMapData]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Live Geospatial Map</h1>
          <p className="text-xs text-slate-400">
            Satellite imagery basemap with analysis and resource layers synced every 30 seconds.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge label={`Provider: ${provider}`} tone="cyan" />
          <StatusBadge
            label={syncError ? "Data sync unavailable" : lastUpdated ? `Synced ${new Date(lastUpdated).toLocaleTimeString()}` : "Syncing map data"}
            tone={syncError ? "rose" : lastUpdated ? "emerald" : "amber"}
          />
          <StatusBadge
            label={`${detections.length} Georeferenced Detections`}
            tone={detections.length > 0 ? "emerald" : "slate"}
          />
          <button
            type="button"
            onClick={() => void refreshMapData(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/30 bg-cosmos-900 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cosmos-800 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowSwipe((v) => !v)}
            className="rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25"
          >
            {showSwipe ? "Hide Before/After Swipe" : "Before/After Swipe View"}
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-4 py-3 text-xs text-cyan-100">
        The base satellite imagery is not a live feed. Map markers and resource records refresh
        automatically; imagery acquisition dates are shown only when supplied by a connected source.
        {syncError && <span className="ml-1 font-semibold">{syncError}</span>}
      </div>

      {showSwipe && (
        <GlassCard
          title="Before & After Imagery Swipe Overlay"
          subtitle="Slide across pre-event baseline vs post-event pass"
        >
          <BeforeAfterSwipe />
        </GlassCard>
      )}

      <DisasterMapClient
        resources={resources}
        detections={detections}
        tileUrl={tileUrl}
        attribution={attribution}
      />
    </div>
  );
}

export default function DisasterMapPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-cyan-300">Loading map...</div>}>
      <MapContent />
    </Suspense>
  );
}
