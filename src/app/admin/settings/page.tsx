"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Database, KeyRound, Save, ShieldCheck } from "lucide-react";
import { apiFetch } from "@/lib/client-api";
import { useAuth } from "@/components/auth/AuthContext";
import { GlassCard } from "@/components/ui/GlassCard";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface SecretStatus {
  configured: boolean;
  maskedPreview: string | null;
}

interface AdminSettingsPayload {
  settings: {
    secretStorage: { backend: string };
    ai: {
      cvProvider: string;
      cvEndpoint: string;
      cvApiKeyStatus: SecretStatus;
      multimodalModel: string;
      multimodalApiKeyStatus: SecretStatus;
      inferenceMode: string;
    };
    satellite: {
      sentinelClientIdConfigured: boolean;
      sentinelClientSecretStatus: SecretStatus;
      sentinelStacEndpoint: string;
      isroBhuvanEndpoint: string;
      isroBhuvanApiKeyStatus: SecretStatus;
    };
    uav: { uavLiveStreamUrl: string };
    mapping: { mapProvider: string; mapTileUrl: string };
    email: {
      emailProvider: string;
      supportFromEmail: string;
      supportReplyToEmail: string;
      supportEmailVerified: boolean;
      resendApiKeyStatus: SecretStatus;
      sendgridApiKeyStatus: SecretStatus;
      smtpHost: string;
      smtpPort: string;
      smtpSecure: boolean;
      smtpUser: string;
      smtpPassStatus: SecretStatus;
    };
  };
  databaseHealth: {
    connected: boolean;
    engine: string;
    postgresConfigured: boolean;
    postgresConnected: boolean | null;
  };
}

export default function AdminSettingsPage() {
  const { user, loading } = useAuth();
  const [data, setData] = useState<AdminSettingsPayload | null>(null);
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);

  // Form inputs (secrets are write-only; blank leaves existing secret untouched)
  const [cvProvider, setCvProvider] = useState("none");
  const [cvEndpoint, setCvEndpoint] = useState("");
  const [cvApiKey, setCvApiKey] = useState("");
  const [multimodalModel, setMultimodalModel] = useState("");
  const [multimodalApiKey, setMultimodalApiKey] = useState("");

  const [sentinelClientId, setSentinelClientId] = useState("");
  const [sentinelClientSecret, setSentinelClientSecret] = useState("");
  const [sentinelStacEndpoint, setSentinelStacEndpoint] = useState("");
  const [isroBhuvanEndpoint, setIsroBhuvanEndpoint] = useState("");
  const [isroBhuvanApiKey, setIsroBhuvanApiKey] = useState("");

  const [uavLiveStreamUrl, setUavLiveStreamUrl] = useState("");
  const [mapProvider, setMapProvider] = useState("esri-world-imagery");
  const [mapTileUrl, setMapTileUrl] = useState("");

  const [emailProvider, setEmailProvider] = useState("none");
  const [supportFromEmail, setSupportFromEmail] = useState("");
  const [supportReplyToEmail, setSupportReplyToEmail] = useState("");
  const [resendApiKey, setResendApiKey] = useState("");
  const [sendgridApiKey, setSendgridApiKey] = useState("");
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState("587");
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");

  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    if (!user || user.role !== "admin") return;
    const res = await apiFetch<AdminSettingsPayload>("/api/admin/settings");
    setData(res);
    setCvProvider(res.settings.ai.cvProvider);
    setCvEndpoint(res.settings.ai.cvEndpoint);
    setMultimodalModel(res.settings.ai.multimodalModel);
    setSentinelStacEndpoint(res.settings.satellite.sentinelStacEndpoint);
    setIsroBhuvanEndpoint(res.settings.satellite.isroBhuvanEndpoint);
    setUavLiveStreamUrl(res.settings.uav.uavLiveStreamUrl);
    setMapProvider(res.settings.mapping.mapProvider);
    setMapTileUrl(res.settings.mapping.mapTileUrl);
    setEmailProvider(res.settings.email.emailProvider);
    setSupportFromEmail(res.settings.email.supportFromEmail);
    setSupportReplyToEmail(res.settings.email.supportReplyToEmail);
    setSmtpHost(res.settings.email.smtpHost);
    setSmtpPort(res.settings.email.smtpPort);
    setSmtpUser(res.settings.email.smtpUser);

    const audit = await apiFetch<{ logs: Array<Record<string, unknown>> }>("/api/admin/audit");
    setAuditLogs(audit.logs || []);
  }, [user]);

  useEffect(() => {
    // State updates happen after the asynchronous settings and audit requests complete.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadSettings();
  }, [loadSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveMsg(null);
    const payload: Record<string, string> = {
      cvProvider,
      cvEndpoint,
      multimodalModel,
      sentinelStacEndpoint,
      isroBhuvanEndpoint,
      uavLiveStreamUrl,
      mapProvider,
      mapTileUrl,
      emailProvider,
      supportFromEmail,
      supportReplyToEmail,
      smtpHost,
      smtpPort,
      smtpUser,
    };
    // Write-only secret fields: only send when operator enters a new value
    if (cvApiKey) payload.cvApiKey = cvApiKey;
    if (multimodalApiKey) payload.multimodalApiKey = multimodalApiKey;
    if (sentinelClientId) payload.sentinelClientId = sentinelClientId;
    if (sentinelClientSecret) payload.sentinelClientSecret = sentinelClientSecret;
    if (isroBhuvanApiKey) payload.isroBhuvanApiKey = isroBhuvanApiKey;
    if (resendApiKey) payload.resendApiKey = resendApiKey;
    if (sendgridApiKey) payload.sendgridApiKey = sendgridApiKey;
    if (smtpPass) payload.smtpPass = smtpPass;

    try {
      await apiFetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      setCvApiKey("");
      setMultimodalApiKey("");
      setSentinelClientSecret("");
      setIsroBhuvanApiKey("");
      setResendApiKey("");
      setSendgridApiKey("");
      setSmtpPass("");
      setSaveMsg("Settings securely updated (secrets encrypted server-side; never returned to browser).");
      await loadSettings();
    } catch (err) {
      setSaveMsg(err instanceof Error ? err.message : "Failed to save settings.");
    }
  };

  if (loading) return <div className="p-8 text-center text-xs text-cyan-300">Checking permissions...</div>;

  if (!user || user.role !== "admin") {
    return (
      <GlassCard title="Restricted Admin Settings" subtitle="RBAC Protected (/admin/settings)">
        <p className="text-xs text-rose-200">
          Administrator role required.{" "}
          <Link href="/login" className="text-cyan-300 underline">
            Sign in as admin
          </Link>
          .
        </p>
      </GlassCard>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Administrator Settings &amp; Secrets Status</h1>
          <p className="text-xs text-slate-400">
            Write-only secret inputs are encrypted in the application database or supplied through
            server environment variables. Raw secrets are never transmitted to the browser.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge
            label={
              data?.databaseHealth.connected
                ? `${data.databaseHealth.engine} connected`
                : "Database unavailable"
            }
            tone={data?.databaseHealth.connected ? "emerald" : "rose"}
          />
          <StatusBadge
            label={
              !data?.databaseHealth.postgresConfigured
                ? "SQLite active"
                : data.databaseHealth.postgresConnected
                ? "PostgreSQL active"
                : "PostgreSQL unavailable"
            }
            tone={
              !data?.databaseHealth.postgresConfigured
                ? "amber"
                : data.databaseHealth.postgresConnected
                ? "emerald"
                : "rose"
            }
          />
          <StatusBadge
            label={`Storage: ${data?.settings.secretStorage.backend || "env"}`}
            tone="cyan"
          />
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-6 text-xs">
        <div className="grid gap-6 lg:grid-cols-2">
          <GlassCard title="AI Model & Multimodal Provider" rightSlot={<KeyRound className="h-4 w-4 text-cyan-400" />}>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-slate-300">CV Provider Mode</label>
                <select
                  value={cvProvider}
                  onChange={(e) => setCvProvider(e.target.value)}
                  className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
                >
                  <option value="none">none (DEMO MODE)</option>
                  <option value="custom-http">custom-http (External CV Endpoint)</option>
                  <option value="gemini-multimodal">gemini-multimodal</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-slate-300">Custom CV Inference Endpoint</label>
                <input
                  type="text"
                  value={cvEndpoint}
                  onChange={(e) => setCvEndpoint(e.target.value)}
                  placeholder="https://inference.internal/detect"
                  className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-300">
                  CV API Key (Write-Only) —{" "}
                  <span className="text-cyan-300">
                    {data?.settings.ai.cvApiKeyStatus.maskedPreview || "not set"}
                  </span>
                </label>
                <input
                  type="password"
                  value={cvApiKey}
                  onChange={(e) => setCvApiKey(e.target.value)}
                  placeholder="Enter new secret key to update"
                  className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-300">Multimodal Model</label>
                <input
                  type="text"
                  value={multimodalModel}
                  onChange={(e) => setMultimodalModel(e.target.value)}
                  placeholder="gemini-2.5-flash"
                  className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-300">
                  Multimodal API Key (Write-Only) —{" "}
                  <span className="text-cyan-300">
                    {data?.settings.ai.multimodalApiKeyStatus.maskedPreview || "not set"}
                  </span>
                </label>
                <input
                  type="password"
                  value={multimodalApiKey}
                  onChange={(e) => setMultimodalApiKey(e.target.value)}
                  placeholder="Enter new secret key to update"
                  className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
                />
              </div>
            </div>
          </GlassCard>

          <GlassCard title="Satellite, UAV & Mapping Providers" rightSlot={<Database className="h-4 w-4 text-cyan-400" />}>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-slate-300">Sentinel STAC Endpoint</label>
                <input
                  type="text"
                  value={sentinelStacEndpoint}
                  onChange={(e) => setSentinelStacEndpoint(e.target.value)}
                  className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-slate-300">Sentinel Client ID</label>
                  <input
                    type="text"
                    value={sentinelClientId}
                    onChange={(e) => setSentinelClientId(e.target.value)}
                    placeholder={
                      data?.settings.satellite.sentinelClientIdConfigured ? "(configured)" : "Not set"
                    }
                    className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-slate-300">
                    Sentinel Secret (
                    {data?.settings.satellite.sentinelClientSecretStatus.configured ? "set" : "unset"})
                  </label>
                  <input
                    type="password"
                    value={sentinelClientSecret}
                    onChange={(e) => setSentinelClientSecret(e.target.value)}
                    placeholder="Write-only"
                    className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-slate-300">ISRO Bhuvan Endpoint</label>
                  <input
                    type="text"
                    value={isroBhuvanEndpoint}
                    onChange={(e) => setIsroBhuvanEndpoint(e.target.value)}
                    className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-slate-300">
                    Bhuvan API Key (
                    {data?.settings.satellite.isroBhuvanApiKeyStatus.configured ? "set" : "unset"})
                  </label>
                  <input
                    type="password"
                    value={isroBhuvanApiKey}
                    onChange={(e) => setIsroBhuvanApiKey(e.target.value)}
                    placeholder="Write-only"
                    className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-slate-300">UAV Live Stream URL</label>
                <input
                  type="text"
                  value={uavLiveStreamUrl}
                  onChange={(e) => setUavLiveStreamUrl(e.target.value)}
                  placeholder="https://uav-gateway.internal/stream"
                  className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-slate-300">Open Mapping Provider</label>
                  <select
                    value={mapProvider}
                    onChange={(e) => setMapProvider(e.target.value)}
                    className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
                  >
                    <option value="osm-leaflet">OpenStreetMap (Leaflet)</option>
                    <option value="opentopomap">OpenTopoMap</option>
                    <option value="esri-world-imagery">Esri Open World Imagery</option>
                    <option value="custom-tile">Custom Open Tile URL</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-slate-300">Tile URL Template</label>
                  <input
                    type="text"
                    value={mapTileUrl}
                    onChange={(e) => setMapTileUrl(e.target.value)}
                    className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
                  />
                </div>
              </div>
            </div>
          </GlassCard>
        </div>

        <GlassCard
          title="Support Email & Delivery Provider"
          subtitle="Configure a real verified sender address and Resend / SendGrid / SMTP backend credentials"
          rightSlot={
            <StatusBadge
              label={
                data?.settings.email.supportEmailVerified
                  ? "Support Email Configured"
                  : "Action Required: Configure Support Email"
              }
              tone={data?.settings.email.supportEmailVerified ? "emerald" : "amber"}
            />
          }
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-slate-300">Email Provider</label>
              <select
                value={emailProvider}
                onChange={(e) => setEmailProvider(e.target.value)}
                className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
              >
                <option value="none">none (disabled)</option>
                <option value="resend">Resend</option>
                <option value="sendgrid">SendGrid</option>
                <option value="smtp">Authenticated SMTP</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-slate-300">Verified Support From Email</label>
              <input
                type="email"
                value={supportFromEmail}
                onChange={(e) => setSupportFromEmail(e.target.value)}
                placeholder="support@yourdomain.org"
                className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-300">Reply-To Email</label>
              <input
                type="email"
                value={supportReplyToEmail}
                onChange={(e) => setSupportReplyToEmail(e.target.value)}
                placeholder="ops@yourdomain.org"
                className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-300">
                Resend Key ({data?.settings.email.resendApiKeyStatus.configured ? "set" : "unset"})
              </label>
              <input
                type="password"
                value={resendApiKey}
                onChange={(e) => setResendApiKey(e.target.value)}
                placeholder="Write-only"
                className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-300">
                SendGrid Key ({data?.settings.email.sendgridApiKeyStatus.configured ? "set" : "unset"})
              </label>
              <input
                type="password"
                value={sendgridApiKey}
                onChange={(e) => setSendgridApiKey(e.target.value)}
                placeholder="Write-only"
                className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-300">SMTP Host</label>
              <input
                type="text"
                value={smtpHost}
                onChange={(e) => setSmtpHost(e.target.value)}
                placeholder="smtp.example.org"
                className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-300">SMTP Port / User</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={smtpPort}
                  onChange={(e) => setSmtpPort(e.target.value)}
                  className="w-20 rounded-lg border border-cyan-500/25 bg-cosmos-950 px-2 py-2 text-white"
                />
                <input
                  type="text"
                  value={smtpUser}
                  onChange={(e) => setSmtpUser(e.target.value)}
                  placeholder="SMTP user"
                  className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-2 py-2 text-white"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-slate-300">
                SMTP Password ({data?.settings.email.smtpPassStatus.configured ? "set" : "unset"})
              </label>
              <input
                type="password"
                value={smtpPass}
                onChange={(e) => setSmtpPass(e.target.value)}
                placeholder="Write-only"
                className="w-full rounded-lg border border-cyan-500/25 bg-cosmos-950 px-3 py-2 text-white"
              />
            </div>
          </div>
        </GlassCard>

        <div className="flex items-center gap-4">
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 font-semibold text-white hover:brightness-110"
          >
            <Save className="h-4 w-4" />
            Save Secure Configuration
          </button>
          {saveMsg && <span className="text-cyan-300">{saveMsg}</span>}
        </div>
      </form>

      <GlassCard title="Security & Approval Audit Trail" rightSlot={<ShieldCheck className="h-4 w-4 text-cyan-400" />}>
        <div className="max-h-60 overflow-auto text-xs">
          <table className="w-full text-left">
            <thead className="border-b border-slate-800 font-mono text-[11px] uppercase text-cyan-300">
              <tr>
                <th className="py-2 pr-3">Timestamp</th>
                <th className="py-2 pr-3">Actor</th>
                <th className="py-2 pr-3">Action</th>
                <th className="py-2 pr-3">Target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {auditLogs.map((l) => (
                <tr key={String(l.id)}>
                  <td className="py-2 pr-3 font-mono text-[11px] text-slate-400">
                    {new Date(String(l.created_at)).toLocaleString()}
                  </td>
                  <td className="py-2 pr-3 text-slate-200">{String(l.actor_email || "anonymous")}</td>
                  <td className="py-2 pr-3 font-mono text-cyan-300">{String(l.action)}</td>
                  <td className="py-2 pr-3 text-slate-300">
                    {String(l.target_type)} {l.target_id ? `(${String(l.target_id)})` : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
}
