"use client";

import React, { useState } from "react";

export function BeforeAfterSwipe({
  beforeSrc,
  afterSrc,
  beforeLabel = "Pre-Event Baseline",
  afterLabel = "Post-Event Pass",
}: {
  beforeSrc?: string | null;
  afterSrc?: string | null;
  beforeLabel?: string;
  afterLabel?: string;
}) {
  const [splitPercent, setSplitPercent] = useState(50);

  return (
    <div className="space-y-3">
      <div className="relative h-72 w-full overflow-hidden rounded-xl border border-cyan-500/25 bg-cosmos-950 select-none">
        {/* After layer (full width underneath) */}
        {afterSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={afterSrc}
            alt={afterLabel}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_35%_60%,rgba(6,182,212,0.35),rgba(239,68,68,0.2)_45%,rgba(3,7,18,0.95)_85%)]">
            <div className="text-center">
              <div className="font-mono text-xs uppercase text-rose-300">{afterLabel}</div>
              <div className="mt-1 text-[11px] text-slate-400">
                Upload post-event satellite/UAV image to preview actual raster
              </div>
            </div>
          </div>
        )}

        {/* Before layer (clipped by splitPercent) */}
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
        >
          {beforeSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={beforeSrc}
              alt={beforeLabel}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_50%_50%,rgba(16,185,129,0.22),rgba(15,23,42,0.95)_80%)]">
              <div className="text-center">
                <div className="font-mono text-xs uppercase text-emerald-300">{beforeLabel}</div>
                <div className="mt-1 text-[11px] text-slate-400">
                  Pre-event baseline visualization
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Vertical divider */}
        <div
          className="pointer-events-none absolute bottom-0 top-0 w-0.5 bg-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.9)]"
          style={{ left: `${splitPercent}%` }}
        />

        <div className="absolute left-3 top-3 rounded bg-cosmos-950/85 px-2 py-1 font-mono text-[10px] text-emerald-300 border border-emerald-500/30">
          {beforeLabel}
        </div>
        <div className="absolute right-3 top-3 rounded bg-cosmos-950/85 px-2 py-1 font-mono text-[10px] text-cyan-300 border border-cyan-500/30">
          {afterLabel}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <span className="font-mono text-[11px] text-slate-400">Swipe Comparison</span>
        <input
          type="range"
          min={0}
          max={100}
          value={splitPercent}
          onChange={(e) => setSplitPercent(Number(e.target.value))}
          aria-label="Before and after imagery comparison slider"
          className="w-full accent-cyan-400"
        />
        <span className="w-10 text-right font-mono text-xs text-cyan-300">{splitPercent}%</span>
      </div>
    </div>
  );
}
