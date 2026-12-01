import { GlassCard } from "@/components/ui/GlassCard";
import { StatusBadge } from "@/components/ui/StatusBadge";

export default function AboutPage() {
  const agents = [
    "1. Disaster Detection Agent — Identifies flooded regions, structural damage, and blocked roads.",
    "2. Object Detection Agent — Detects people, vehicles, buildings, and roads with confidence scores.",
    "3. Geospatial Agent — Processes EXIF/XMP GPS, gimbal attitude, and GeoTIFF affine transforms.",
    "4. Damage Assessment Agent — Quantifies compromised infrastructure and damage ratios.",
    "5. Risk Analysis Agent — Prioritizes high-risk zones using life-safety and infrastructure exposure.",
    "6. Resource Planning Agent — Evaluates shelters, hospitals, rescue units, and route accessibility.",
    "7. Emergency Response Agent — Produces explainable recommendations gated by human approval.",
    "8. Report Generation Agent — Compiles PDF, CSV, and GeoJSON reports with provenance tags.",
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">About DisasterX AI &amp; Integrity Standards</h1>
        <p className="text-xs text-slate-400">
          Built on strict scientific honesty, geospatial rigor, human-in-the-loop governance, and
          defense-in-depth cybersecurity.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <GlassCard
          title="Honesty & Non-Fabrication Commitments"
          rightSlot={<StatusBadge label="Verified Principles" tone="emerald" />}
        >
          <ul className="space-y-2.5 text-xs leading-relaxed text-slate-300">
            <li>
              <strong className="text-cyan-300">Inference Transparency:</strong> When no external
              trained computer vision model or multimodal API key is configured, outputs are
              explicitly badged <strong>DEMO MODE</strong> with documented limitations.
            </li>
            <li>
              <strong className="text-cyan-300">Georeferencing Rigor:</strong> Coordinates are
              computed only from real GeoTIFF transforms or EXIF/XMP GPS metadata. Missing GPS
              remains <code>null</code> with <code>uncalibrated_no_gps</code> status—never invented.
            </li>
            <li>
              <strong className="text-cyan-300">Feed Status Honesty:</strong> Satellite providers
              and UAV stream endpoints accurately report configured, offline, or not-configured
              status.
            </li>
            <li>
              <strong className="text-cyan-300">AI vs Official Boundary:</strong> All AI response
              suggestions are separated from official emergency instructions and require human
              approval.
            </li>
          </ul>
        </GlassCard>

        <GlassCard title="8-Agent Architecture Roster" rightSlot={<StatusBadge label="Multi-Agent" tone="cyan" />}>
          <ul className="space-y-2 text-xs text-slate-300">
            {agents.map((a) => (
              <li key={a} className="rounded-lg border border-slate-800 bg-cosmos-950/60 px-3 py-2">
                {a}
              </li>
            ))}
          </ul>
        </GlassCard>
      </div>
    </div>
  );
}
