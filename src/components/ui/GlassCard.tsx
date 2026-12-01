import React from "react";

export function GlassCard({
  children,
  className = "",
  title,
  subtitle,
  rightSlot,
}: {
  children: React.ReactNode;
  className?: string;
  title?: string;
  subtitle?: string;
  rightSlot?: React.ReactNode;
}) {
  return (
    <section className={`cosmic-glass rounded-2xl p-5 ${className}`}>
      {(title || rightSlot) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-cyan-500/15 pb-3">
          <div>
            {title && <h2 className="text-base font-semibold text-white">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>}
          </div>
          {rightSlot}
        </div>
      )}
      {children}
    </section>
  );
}
