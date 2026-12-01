"use client";

export function readCsrfCookie(): string {
  if (typeof document === "undefined") return "";
  const match = document.cookie
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith("dx_csrf="));
  return match ? decodeURIComponent(match.split("=").slice(1).join("=")) : "";
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method || "GET").toUpperCase();
  const headers = new Headers(options.headers || {});

  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    const csrf = readCsrfCookie();
    if (csrf && !headers.has("x-csrf-token")) {
      headers.set("x-csrf-token", csrf);
    }
  }

  const resp = await fetch(url, {
    ...options,
    headers,
    credentials: "same-origin",
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const errMsg =
      typeof (data as { error?: string }).error === "string"
        ? (data as { error: string }).error
        : `Request failed with status ${resp.status}`;
    throw new Error(errMsg);
  }
  return data as T;
}

export interface AnalysisJobDetails {
  job: {
    status: "queued" | "processing" | "completed" | "failed";
    mode: "LIVE_INFERENCE" | "DEMO_MODE";
    metadata_json: string;
    summary_json: string;
  };
  detections: Array<{
    id: string;
    object_class: string;
    confidence: number;
    severity: string;
    frame_index: number;
    lat: number | null;
    lon: number | null;
    accuracy_status: string;
  }>;
  agents: Array<Record<string, unknown>>;
}

export async function waitForAnalysisJob(
  jobId: string,
  onStatus?: (status: AnalysisJobDetails["job"]["status"]) => void
): Promise<AnalysisJobDetails> {
  const deadline = Date.now() + 10 * 60_000;
  while (Date.now() < deadline) {
    const details = await apiFetch<AnalysisJobDetails>(
      `/api/analyze/jobs?jobId=${encodeURIComponent(jobId)}`,
      { cache: "no-store" }
    );
    onStatus?.(details.job.status);

    if (details.job.status === "completed") return details;
    if (details.job.status === "failed") {
      let message = "Analysis processing failed. Check the job details or worker logs.";
      try {
        const summary = JSON.parse(details.job.summary_json) as { error?: string };
        if (typeof summary.error === "string") message = summary.error;
      } catch {
        // Keep the generic failure message if persisted job details are malformed.
      }
      throw new Error(message);
    }

    await new Promise((resolve) => window.setTimeout(resolve, 2000));
  }
  throw new Error("Analysis is still running. Reopen the job from the dashboard to check progress.");
}
