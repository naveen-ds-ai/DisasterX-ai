"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { Layers, Search, Crosshair, ZoomIn, ZoomOut, Info } from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";

export interface MapResource {
  id: string;
  name: string;
  resource_type: string;
  lat: number;
  lon: number;
  capacity: number;
  available_units: number;
  status: string;
  address: string;
  is_sample: number;
}

export interface MapDetection {
  id: string;
  job_id: string;
  job_title?: string;
  inference_mode?: string;
  object_class: string;
  confidence: number;
  bbox_json: string;
  lat: number | null;
  lon: number | null;
  altitude: number | null;
  accuracy_status: string;
  accuracy_meters: number | null;
  severity: string;
  created_at: string;
}

const LAYER_KEYS = [
  { id: "flooded", label: "Disaster & Flooded Zones", color: "#06b6d4" },
  { id: "buildings", label: "Detected / Damaged Buildings", color: "#f59e0b" },
  { id: "people", label: "Detected People", color: "#f43f5e" },
  { id: "vehicles", label: "Detected Vehicles", color: "#a78bfa" },
  { id: "roads", label: "Roads & Blocked Routes", color: "#ef4444" },
  { id: "hospitals", label: "Hospitals & Heliports", color: "#10b981" },
  { id: "shelters", label: "Emergency Shelters", color: "#3b82f6" },
  { id: "resources", label: "Rescue Units & Depots", color: "#22d3ee" },
] as const;

type LayerId = (typeof LAYER_KEYS)[number]["id"];

function classifyDetectionLayer(objectClass: string): LayerId {
  if (objectClass === "Flooded regions") return "flooded";
  if (objectClass === "Buildings" || objectClass === "Damaged structures") return "buildings";
  if (objectClass === "People") return "people";
  if (objectClass === "Vehicles") return "vehicles";
  return "roads";
}

function classifyResourceLayer(resourceType: string): LayerId {
  if (resourceType === "hospital" || resourceType === "heliport") return "hospitals";
  if (resourceType === "shelter") return "shelters";
  return "resources";
}

export default function DisasterMapClient({
  resources,
  detections,
  tileUrl,
  attribution,
}: {
  resources: MapResource[];
  detections: MapDetection[];
  tileUrl: string;
  attribution: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<Record<LayerId, L.LayerGroup> | null>(null);
  const hasAutoCenteredRef = useRef(false);

  const [enabledLayers, setEnabledLayers] = useState<Record<LayerId, boolean>>({
    flooded: true,
    buildings: true,
    people: true,
    vehicles: true,
    roads: true,
    hospitals: true,
    shelters: true,
    resources: true,
  });

  const [cursorCoords, setCursorCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchStatus, setSearchStatus] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<
    | { kind: "detection"; data: MapDetection }
    | { kind: "resource"; data: MapResource }
    | null
  >(null);

  const layerColors = useMemo(
    () => Object.fromEntries(LAYER_KEYS.map((l) => [l.id, l.color])) as Record<LayerId, string>,
    []
  );

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [13.0827, 80.2707],
      zoom: 12,
      zoomControl: false,
    });

    L.tileLayer(tileUrl, {
      maxZoom: 19,
      attribution,
    }).addTo(map);

    const groups: Record<LayerId, L.LayerGroup> = {
      flooded: L.layerGroup().addTo(map),
      buildings: L.layerGroup().addTo(map),
      people: L.layerGroup().addTo(map),
      vehicles: L.layerGroup().addTo(map),
      roads: L.layerGroup().addTo(map),
      hospitals: L.layerGroup().addTo(map),
      shelters: L.layerGroup().addTo(map),
      resources: L.layerGroup().addTo(map),
    };

    map.on("mousemove", (e: L.LeafletMouseEvent) => {
      setCursorCoords({
        lat: Number(e.latlng.lat.toFixed(5)),
        lon: Number(e.latlng.lng.toFixed(5)),
      });
    });

    mapRef.current = map;
    layersRef.current = groups;

    return () => {
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
      hasAutoCenteredRef.current = false;
    };
  }, [tileUrl, attribution]);

  useEffect(() => {
    if (!mapRef.current || hasAutoCenteredRef.current) return;
    if (resources.length > 0) {
      const bounds = L.latLngBounds(resources.map((resource) => [resource.lat, resource.lon]));
      if (bounds.getNorthEast().equals(bounds.getSouthWest())) {
        mapRef.current.setView(bounds.getCenter(), 12);
      } else {
        mapRef.current.fitBounds(bounds, { padding: [36, 36], maxZoom: 12 });
      }
      hasAutoCenteredRef.current = true;
      return;
    }

    const detection = detections.find((item) => item.lat !== null && item.lon !== null);
    if (detection && detection.lat !== null && detection.lon !== null) {
      mapRef.current.setView([detection.lat, detection.lon], 12);
      hasAutoCenteredRef.current = true;
    }
  }, [detections, resources]);

  // Populate markers & detection polygons when data or layer toggles change
  useEffect(() => {
    const map = mapRef.current;
    const groups = layersRef.current;
    if (!map || !groups) return;

    (Object.keys(groups) as LayerId[]).forEach((k) => {
      groups[k].clearLayers();
      if (enabledLayers[k]) {
        if (!map.hasLayer(groups[k])) groups[k].addTo(map);
      } else {
        if (map.hasLayer(groups[k])) map.removeLayer(groups[k]);
      }
    });

    for (const r of resources) {
      const layerId = classifyResourceLayer(r.resource_type);
      const color = layerColors[layerId];
      const marker = L.marker([r.lat, r.lon], {
        icon: L.divIcon({
          className: "",
          html: `<span style="display:block;width:16px;height:16px;border:2px solid #fff;border-radius:50%;background:${color};box-shadow:0 0 12px ${color}"></span>`,
          iconSize: [16, 16],
          iconAnchor: [8, 8],
        }),
        title: r.name,
        alt: r.name,
        keyboard: true,
      });
      marker.on("click", () => setSelectedItem({ kind: "resource", data: r }));
      const tooltip = document.createElement("span");
      tooltip.textContent = `${r.name} (${r.resource_type})`;
      marker.bindTooltip(tooltip);
      marker.addTo(groups[layerId]);
    }

    for (const d of detections) {
      if (d.lat === null || d.lon === null) continue;
      const layerId = classifyDetectionLayer(d.object_class);
      const color = layerColors[layerId];

      // Detection marker
      const marker = L.circleMarker([d.lat, d.lon], {
        radius: 7,
        color: "#ffffff",
        fillColor: color,
        fillOpacity: 0.9,
        weight: 1.5,
      });
      marker.on("click", () => setSelectedItem({ kind: "detection", data: d }));
      marker.bindTooltip(
        `${d.object_class} (${(d.confidence * 100).toFixed(0)}%) [${d.inference_mode || "DEMO"}]`
      );
      marker.addTo(groups[layerId]);

      // Projected bounding box polygon footprint around georeferenced detection
      try {
        const bbox = JSON.parse(d.bbox_json) as { width?: number; height?: number };
        const dLat = Math.max(0.0004, (bbox.height || 0.1) * 0.003);
        const dLon = Math.max(0.0004, (bbox.width || 0.1) * 0.003);
        const rect = L.rectangle(
          [
            [d.lat - dLat, d.lon - dLon],
            [d.lat + dLat, d.lon + dLon],
          ],
          {
            color,
            weight: 1.5,
            fillOpacity: 0.18,
            dashArray: d.inference_mode === "DEMO_MODE" ? "4 4" : undefined,
          }
        );
        rect.on("click", () => setSelectedItem({ kind: "detection", data: d }));
        rect.addTo(groups[layerId]);
      } catch {
        // ignore invalid bbox_json
      }
    }
  }, [resources, detections, enabledLayers, layerColors]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q || !mapRef.current) return;

    // Support direct "lat, lon" coordinate jump offline
    const coordMatch = q.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (coordMatch) {
      const lat = Number(coordMatch[1]);
      const lon = Number(coordMatch[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
        mapRef.current.setView([lat, lon], 14);
        setSearchStatus(`Centered on coordinates (${lat.toFixed(4)}, ${lon.toFixed(4)}).`);
        return;
      }
    }

    setSearchStatus("Searching OpenStreetMap Nominatim...");
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`
      );
      const data = (await resp.json()) as Array<{ lat: string; lon: string; display_name: string }>;
      if (data.length > 0) {
        const lat = Number(data[0].lat);
        const lon = Number(data[0].lon);
        mapRef.current.setView([lat, lon], 13);
        setSearchStatus(`Located: ${data[0].display_name}`);
      } else {
        setSearchStatus("Location not found. Try 'lat, lon' coordinates.");
      }
    } catch {
      setSearchStatus("Search service unreachable. Enter 'lat, lon' coordinates directly.");
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Left Sidebar: Search & Layer Toggles */}
      <div className="space-y-4 lg:col-span-3">
        <div className="cosmic-glass rounded-2xl p-4">
          <form onSubmit={handleSearch} className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-cyan-300">
              <Search className="h-3.5 w-3.5" />
              Location / Coordinate Search
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="City or 13.08, 80.27"
                className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950/80 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-cyan-500/20 border border-cyan-400/40 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/30"
              >
                Go
              </button>
            </div>
            {searchStatus && <p className="text-[11px] text-slate-400">{searchStatus}</p>}
          </form>
        </div>

        <div className="cosmic-glass rounded-2xl p-4">
          <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-cyan-300">
            <Layers className="h-3.5 w-3.5" />
            Geospatial Layers
          </div>
          <div className="space-y-2">
            {LAYER_KEYS.map((layer) => (
              <label
                key={layer.id}
                className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-800/90 bg-cosmos-950/50 px-2.5 py-2 text-xs text-slate-200 hover:border-cyan-500/30"
              >
                <span className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: layer.color }}
                  />
                  {layer.label}
                </span>
                <input
                  type="checkbox"
                  checked={enabledLayers[layer.id]}
                  onChange={() =>
                    setEnabledLayers((prev) => ({
                      ...prev,
                      [layer.id]: !prev[layer.id],
                    }))
                  }
                  className="accent-cyan-400"
                />
              </label>
            ))}
          </div>
        </div>

        {/* Inspection Panel */}
        <div className="cosmic-glass rounded-2xl p-4">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-cyan-300">
            <Info className="h-3.5 w-3.5" />
            Feature Inspection
          </div>
          {!selectedItem ? (
            <p className="text-xs text-slate-400">
              Click any facility marker, detection marker, or bounding polygon on the map to inspect
              telemetry and positional accuracy metadata.
            </p>
          ) : selectedItem.kind === "resource" ? (
            <div className="space-y-1.5 text-xs">
              <div className="font-semibold text-white">{selectedItem.data.name}</div>
              <StatusBadge
                label={selectedItem.data.is_sample ? "Sample Inventory" : "Live Resource"}
                tone={selectedItem.data.is_sample ? "amber" : "emerald"}
              />
              <div className="text-slate-300">Type: {selectedItem.data.resource_type}</div>
              <div className="text-slate-300">
                Available: {selectedItem.data.available_units} / {selectedItem.data.capacity}
              </div>
              <div className="font-mono text-[11px] text-cyan-300">
                {selectedItem.data.lat.toFixed(5)}, {selectedItem.data.lon.toFixed(5)}
              </div>
              <div className="text-slate-400">{selectedItem.data.address}</div>
            </div>
          ) : (
            <div className="space-y-1.5 text-xs">
              <div className="font-semibold text-white">{selectedItem.data.object_class}</div>
              <StatusBadge
                label={selectedItem.data.inference_mode || "DEMO_MODE"}
                tone={selectedItem.data.inference_mode === "LIVE_INFERENCE" ? "emerald" : "amber"}
              />
              <div className="text-slate-300">
                Confidence: {(selectedItem.data.confidence * 100).toFixed(1)}%
              </div>
              <div className="text-slate-300">Severity: {selectedItem.data.severity}</div>
              <div className="font-mono text-[11px] text-cyan-300">
                {selectedItem.data.lat?.toFixed(6)}, {selectedItem.data.lon?.toFixed(6)}
              </div>
              <div className="text-[11px] text-slate-400">
                Accuracy Status: {selectedItem.data.accuracy_status}
                {selectedItem.data.accuracy_meters
                  ? ` (±${selectedItem.data.accuracy_meters}m)`
                  : " (RMSE unvalidated)"}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Main Map Viewport */}
      <div className="relative overflow-hidden rounded-2xl border border-cyan-500/25 lg:col-span-9">
        <div ref={containerRef} className="h-[580px] w-full" />

        {/* Custom Zoom & Coordinate HUD */}
        <div className="pointer-events-none absolute right-3 top-3 z-[400] flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn()}
            className="pointer-events-auto rounded-lg border border-cyan-500/35 bg-cosmos-950/90 p-2 text-cyan-200 hover:bg-cosmos-800"
            title="Zoom in"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut()}
            className="pointer-events-auto rounded-lg border border-cyan-500/35 bg-cosmos-950/90 p-2 text-cyan-200 hover:bg-cosmos-800"
            title="Zoom out"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
        </div>

        <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex items-center gap-2 rounded-lg border border-cyan-500/30 bg-cosmos-950/90 px-3 py-1.5 font-mono text-[11px] text-cyan-200">
          <Crosshair className="h-3.5 w-3.5 text-cyan-400" />
          {cursorCoords
            ? `LAT ${cursorCoords.lat.toFixed(5)} | LON ${cursorCoords.lon.toFixed(5)}`
            : "Move cursor over map for coordinates"}
        </div>
      </div>
    </div>
  );
}
