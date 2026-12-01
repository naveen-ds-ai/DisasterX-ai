"use client";

import React, { useState } from "react";

interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => React.ReactNode;
}

/**
 * Windowed/virtualized list renderer for large detection & support ticket tables.
 */
export function VirtualTable<T>({
  rows,
  columns,
  rowHeight = 46,
  viewportHeight = 360,
  emptyText = "No records found.",
}: {
  rows: T[];
  columns: Column<T>[];
  rowHeight?: number;
  viewportHeight?: number;
  emptyText?: string;
}) {
  const [scrollTop, setScrollTop] = useState(0);

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-slate-800 bg-cosmos-950/60 p-6 text-center text-xs text-slate-400">
        {emptyText}
      </div>
    );
  }

  const totalHeight = rows.length * rowHeight;
  const visibleCount = Math.ceil(viewportHeight / rowHeight) + 4;
  const startIdx = Math.max(0, Math.floor(scrollTop / rowHeight) - 2);
  const endIdx = Math.min(rows.length, startIdx + visibleCount);
  const offsetY = startIdx * rowHeight;
  const visibleRows = rows.slice(startIdx, endIdx);

  return (
    <div
      className="overflow-auto rounded-xl border border-cyan-500/20 bg-cosmos-950/70"
      style={{ maxHeight: viewportHeight }}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
    >
      <div className="sticky top-0 z-10 grid border-b border-cyan-500/20 bg-cosmos-900/95 px-3 py-2.5 text-[11px] font-mono uppercase tracking-wider text-cyan-300"
        style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}
      >
        {columns.map((col) => (
          <div key={col.key} className="truncate pr-2">
            {col.header}
          </div>
        ))}
      </div>

      <div style={{ height: totalHeight, position: "relative" }}>
        <div style={{ transform: `translateY(${offsetY}px)` }}>
          {visibleRows.map((row, i) => (
            <div
              key={startIdx + i}
              className="grid items-center border-b border-slate-800/80 px-3 text-xs text-slate-200 hover:bg-cyan-500/5"
              style={{
                height: rowHeight,
                gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))`,
              }}
            >
              {columns.map((col) => (
                <div key={col.key} className="truncate pr-2">
                  {col.render(row)}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
