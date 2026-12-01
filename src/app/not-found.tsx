import Link from "next/link";
import { GlassCard } from "@/components/ui/GlassCard";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-lg py-12">
      <GlassCard
        title="404 — Telemetry Route Not Found"
        subtitle="Requested orbital sector or command route does not exist."
      >
        <p className="mb-4 text-xs text-slate-300">
          Return to the DisasterX AI command center to access live dashboards, satellite/UAV
          analysis, AI agents, or geospatial mapping.
        </p>
        <Link
          href="/"
          className="inline-flex rounded-xl bg-cyan-500/20 border border-cyan-400/40 px-4 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30"
        >
          Return to Home
        </Link>
      </GlassCard>
    </div>
  );
}
