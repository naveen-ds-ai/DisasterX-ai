"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Orbit, ShieldCheck, X, LogOut, UserCheck } from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";

const MAIN_LINKS = [
  { href: "/", label: "Home" },
  { href: "/dashboard", label: "Live Dashboard" },
  { href: "/satellite", label: "Satellite Analysis" },
  { href: "/uav", label: "UAV Analysis" },
  { href: "/agents", label: "AI Agents" },
  { href: "/map", label: "Disaster Map" },
  { href: "/reports", label: "Reports" },
  { href: "/resources", label: "Resources" },
  { href: "/support", label: "Support" },
  { href: "/about", label: "About" },
];

export function Navbar() {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-cyan-500/20 bg-cosmos-950/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-2.5 text-white shrink-0">
          <div className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-400/40 bg-cyan-500/10 shadow-[0_0_20px_rgba(34,211,238,0.25)]">
            <Orbit className="h-5 w-5 text-cyan-400" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-wider text-white">
              DISASTER<span className="text-cyan-400">X</span> AI
            </div>
            <div className="text-[10px] font-mono uppercase tracking-widest text-slate-400">
              Orbital &amp; UAV Command
            </div>
          </div>
        </Link>

        <nav aria-label="Main navigation" className="hidden xl:flex items-center gap-1">
          {MAIN_LINKS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "bg-cyan-500/20 text-cyan-300 border border-cyan-400/40"
                    : "text-slate-300 hover:bg-white/5 hover:text-white"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          {user?.role === "admin" && (
            <div className="hidden md:flex items-center gap-1.5">
              <Link
                href="/admin/support"
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium border ${
                  pathname.startsWith("/admin/support")
                    ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                    : "border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
                }`}
              >
                Admin Support
              </Link>
              <Link
                href="/admin/settings"
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium border ${
                  pathname.startsWith("/admin/settings")
                    ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                    : "border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
                }`}
              >
                Admin Settings
              </Link>
            </div>
          )}

          {user ? (
            <div className="flex items-center gap-2">
              <span className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/25 bg-cosmos-800/80 px-2.5 py-1 text-xs text-slate-200">
                <UserCheck className="h-3.5 w-3.5 text-cyan-400" />
                <span className="max-w-[120px] truncate">{user.name}</span>
                <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[10px] uppercase text-cyan-300">
                  {user.role}
                </span>
              </span>
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/80 px-2.5 py-1.5 text-xs text-slate-300 hover:border-rose-400/40 hover:text-rose-200"
                title="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Operator Sign In
            </Link>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="xl:hidden rounded-lg border border-slate-700 p-2 text-slate-200 hover:bg-white/5"
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="xl:hidden border-t border-cyan-500/15 bg-cosmos-950/95 px-4 py-3">
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {MAIN_LINKS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`rounded-lg px-3 py-2 text-xs font-medium ${
                    active
                      ? "bg-cyan-500/20 text-cyan-300 border border-cyan-400/40"
                      : "text-slate-300 hover:bg-white/5"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            {user?.role === "admin" && (
              <>
                <Link
                  href="/admin/support"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
                >
                  Admin Support
                </Link>
                <Link
                  href="/admin/settings"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
                >
                  Admin Settings
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
