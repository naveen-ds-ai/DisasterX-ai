"use client";

import React from "react";

export function DetectionBarChart({
  data,
}: {
  data: Array<{ objectClass: string; count: number; avgConfidence: number }>;
}) {
  if (data.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-xl border border-slate-800 bg-cosmos-950/50 text-xs text-slate-400">
        No detection records available yet.
      </div>
    );
  }

  const maxCount = Math.max(...data.map((d) => d.count), 1);

  return (
    <div className="space-y-2.5">
      {data.map((item) => {
        const pct = Math.round((item.count / maxCount) * 100);
        return (
          <div key={item.objectClass} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-200">{item.objectClass}</span>
              <span className="font-mono text-cyan-300">
                {item.count} <span className="text-slate-500">(conf {(item.avgConfidence * 100).toFixed(0)}%)</span>
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800/90">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-500 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
