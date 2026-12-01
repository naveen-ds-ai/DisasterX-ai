"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, UserPlus } from "lucide-react";
import { apiFetch } from "@/lib/client-api";
import { useAuth } from "@/components/auth/AuthContext";
import { GlassCard } from "@/components/ui/GlassCard";

export default function LoginPage() {
  const router = useRouter();
  const { refresh } = useAuth();
  const [tab, setTab] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (tab === "login") {
        await apiFetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
      } else {
        await apiFetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, email, password }),
        });
      }
      await refresh();
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md py-6">
      <GlassCard
        title={tab === "login" ? "Operator Sign In" : "Create Operator Account"}
        subtitle="Secured via HTTP-only signed session cookies, scrypt hashing, and CSRF verification."
      >
        <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-cosmos-950/70 p-1 text-xs">
          <button
            type="button"
            onClick={() => setTab("login")}
            className={`rounded-lg py-2 font-semibold ${
              tab === "login"
                ? "bg-cyan-500/20 text-cyan-200 border border-cyan-400/40"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setTab("register")}
            className={`rounded-lg py-2 font-semibold ${
              tab === "register"
                ? "bg-cyan-500/20 text-cyan-200 border border-cyan-400/40"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Register
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-4 text-xs">
          {tab === "register" && (
            <div>
              <label className="mb-1 block font-medium text-slate-300">Full Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Dr. A. Sharma"
                className="w-full rounded-xl border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block font-medium text-slate-300">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="operator@agency.org"
              className="w-full rounded-xl border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-300">Password</label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 8 chars, 1 uppercase, 1 digit"
              className="w-full rounded-xl border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white focus:border-cyan-400 focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/15 p-2.5 text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 py-2.5 font-semibold text-white hover:brightness-110 disabled:opacity-50"
          >
            {tab === "login" ? <Lock className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
            {submitting
              ? "Authenticating..."
              : tab === "login"
              ? "Sign In to Command Console"
              : "Create Standard Operator Account"}
          </button>

          <p className="text-[11px] text-slate-400">
            Admin accounts are provisioned strictly via server environment variables
            (`DISASTERX_ADMIN_EMAIL` / `DISASTERX_ADMIN_PASSWORD`) and are never exposed in client code.
          </p>
        </form>
      </GlassCard>
    </div>
  );
}
