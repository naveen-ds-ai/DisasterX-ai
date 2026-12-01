import React from "react";

export type BadgeTone = "cyan" | "amber" | "emerald" | "rose" | "slate" | "blue";

const TONE_MAP: Record<BadgeTone, string> = {
  cyan: "border-cyan-400/40 bg-cyan-500/15 text-cyan-200",
  amber: "border-amber-400/50 bg-amber-500/15 text-amber-200",
  emerald: "border-emerald-400/45 bg-emerald-500/15 text-emerald-200",
  rose: "border-rose-400/45 bg-rose-500/15 text-rose-200",
  slate: "border-slate-500/40 bg-slate-800/70 text-slate-300",
  blue: "border-blue-400/45 bg-blue-500/15 text-blue-200",
};

export function StatusBadge({
  label,
  tone = "cyan",
}: {
  label: string;
  tone?: BadgeTone;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wide ${TONE_MAP[tone]}`}
    >
      {label}
    </span>
  );
}
