import Link from "next/link";

export function Footer() {
  return (
    <footer className="relative z-10 mt-16 border-t border-cyan-500/15 bg-cosmos-950/90 py-8 text-xs text-slate-400 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-semibold text-slate-200">
            DISASTERX AI — Agentic Orbital &amp; UAV Disaster Assessment System
          </p>
          <p className="mt-1 text-slate-400">
            Decision-support telemetry with mandatory human-in-the-loop review. Always verify against
            official local civil defense &amp; emergency directives.
          </p>
          <p className="mt-1 text-[10px] text-slate-400">
            Satellite imagery © Esri and contributors. Imagery freshness depends on the selected source.
          </p>
        </div>
        <div className="flex flex-wrap gap-4">
          <Link href="/about" className="hover:text-cyan-300">
            System Integrity
          </Link>
          <Link href="/support" className="hover:text-cyan-300">
            Help Centre
          </Link>
          <Link href="/reports" className="hover:text-cyan-300">
            Reports
          </Link>
          <Link href="/login" className="hover:text-cyan-300">
            Operator Access
          </Link>
        </div>
      </div>
    </footer>
  );
}
