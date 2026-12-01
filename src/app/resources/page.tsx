"use client";

import React, { useEffect, useState } from "react";
import { Building2, PlusCircle } from "lucide-react";
import { apiFetch } from "@/lib/client-api";
import { useAuth } from "@/components/auth/AuthContext";
import { GlassCard } from "@/components/ui/GlassCard";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface ResourceItem {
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

export default function ResourcesPage() {
  const { user } = useAuth();
  const [resources, setResources] = useState<ResourceItem[]>([]);
  const [name, setName] = useState("");
  const [resourceType, setResourceType] = useState("shelter");
  const [lat, setLat] = useState("13.085");
  const [lon, setLon] = useState("80.265");
  const [capacity, setCapacity] = useState("250");
  const [availableUnits, setAvailableUnits] = useState("200");
  const [address, setAddress] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => {
    fetch("/api/resources")
      .then((r) => r.json())
      .then((d: { resources: ResourceItem[] }) => setResources(d.resources || []))
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const addResource = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch("/api/resources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          resourceType,
          lat: Number(lat),
          lon: Number(lon),
          capacity: Number(capacity),
          availableUnits: Number(availableUnits),
          status: "operational",
          address,
        }),
      });
      setName("");
      setAddress("");
      setMsg("Live emergency resource added to geospatial database.");
      load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Failed to add resource.");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Emergency Resources &amp; Critical Infrastructure</h1>
        <p className="text-xs text-slate-400">
          Hospitals, emergency shelters, rescue units, heliports, and logistics depots referenced by
          the Resource Planning &amp; Emergency Response agents.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {resources.map((r) => (
          <GlassCard key={r.id} className="p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Building2 className="h-4 w-4 text-cyan-400" />
                {r.name}
              </div>
              <StatusBadge
                label={r.is_sample ? "Sample Data" : "Verified Live"}
                tone={r.is_sample ? "amber" : "emerald"}
              />
            </div>
            <div className="mt-2 space-y-1 text-xs text-slate-300">
              <div>Type: {r.resource_type} | Status: {r.status}</div>
              <div>
                Available Units: <strong className="text-cyan-300">{r.available_units}</strong> /{" "}
                {r.capacity}
              </div>
              <div className="font-mono text-[11px] text-slate-400">
                {r.lat.toFixed(5)}, {r.lon.toFixed(5)}
              </div>
              <div className="text-slate-400">{r.address}</div>
            </div>
          </GlassCard>
        ))}
      </div>

      {(user?.role === "admin" || user?.role === "analyst") && (
        <GlassCard
          title="Register Live Facility / Rescue Asset"
          subtitle="Restricted to Analyst & Admin roles"
          rightSlot={<PlusCircle className="h-4 w-4 text-cyan-400" />}
        >
          <form onSubmit={addResource} className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <input
              type="text"
              required
              placeholder="Facility / Unit Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
            />
            <select
              value={resourceType}
              onChange={(e) => setResourceType(e.target.value)}
              className="rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
            >
              <option value="hospital">Hospital</option>
              <option value="shelter">Emergency Shelter</option>
              <option value="rescue_unit">Rescue Unit</option>
              <option value="heliport">Heliport</option>
              <option value="depot">Logistics Depot</option>
            </select>
            <input
              type="number"
              step="any"
              required
              placeholder="Latitude"
              value={lat}
              onChange={(e) => setLat(e.target.value)}
              className="rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
            />
            <input
              type="number"
              step="any"
              required
              placeholder="Longitude"
              value={lon}
              onChange={(e) => setLon(e.target.value)}
              className="rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
            />
            <input
              type="number"
              required
              placeholder="Capacity"
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
              className="rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
            />
            <input
              type="number"
              required
              placeholder="Available Units"
              value={availableUnits}
              onChange={(e) => setAvailableUnits(e.target.value)}
              className="rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
            />
            <input
              type="text"
              required
              placeholder="Address / Sector"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white sm:col-span-2"
            />
            <button
              type="submit"
              className="rounded-xl bg-cyan-500/20 border border-cyan-400/40 px-4 py-2 font-semibold text-cyan-200 hover:bg-cyan-500/30"
            >
              Add Resource
            </button>
          </form>
          {msg && <p className="mt-2 text-xs text-cyan-300">{msg}</p>}
        </GlassCard>
      )}
    </div>
  );
}
