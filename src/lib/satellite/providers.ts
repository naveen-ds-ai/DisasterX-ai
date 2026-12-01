import { getServerSetting } from "@/lib/settings/config";

export interface SatelliteProviderStatus {
  id: "sentinel-1" | "sentinel-2" | "isro-bhuvan" | "stac-open";
  name: string;
  modality: string;
  connectionStatus: "connected" | "configured" | "not_configured";
  endpoint: string;
  note: string;
}

export interface StacSearchResult {
  id: string;
  collection: string;
  datetime: string;
  cloudCover: number | null;
  bbox: number[] | null;
  assetPreviewUrl: string | null;
  sourceMode: "LIVE_STAC_API" | "OFFLINE_UNAVAILABLE";
}

function publicEndpoint(endpoint: string): string {
  try {
    const url = new URL(endpoint);
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return "Configured endpoint";
  }
}

export async function getSatelliteProvidersStatus(): Promise<SatelliteProviderStatus[]> {
  const [
    sentinelId,
    sentinelSecret,
    configuredStacEndpoint,
    bhuvanEndpoint,
    bhuvanKey,
  ] = await Promise.all([
    getServerSetting("sentinelClientId"),
    getServerSetting("sentinelClientSecret"),
    getServerSetting("sentinelStacEndpoint"),
    getServerSetting("isroBhuvanEndpoint"),
    getServerSetting("isroBhuvanApiKey"),
  ]);
  const stacEndpoint = configuredStacEndpoint || "https://earth-search.aws.element84.com/v1";

  const sentinelConfigured = Boolean(sentinelId && sentinelSecret);

  return [
    {
      id: "sentinel-1",
      name: "Copernicus Sentinel-1 SAR",
      modality: "C-band Synthetic Aperture Radar (cloud-penetrating flood & structure change)",
      connectionStatus: sentinelConfigured ? "configured" : "not_configured",
      endpoint: "https://sh.dataspace.copernicus.eu",
      note: sentinelConfigured
        ? "Credentials stored on server. Live Copernicus OAuth acquisition is not enabled; public STAC search remains available."
        : "Not configured. Add Sentinel Client ID & Secret in Admin Settings; authenticated SAR ingestion is not enabled.",
    },
    {
      id: "sentinel-2",
      name: "Copernicus Sentinel-2 Optical",
      modality: "10m Multispectral Optical (RGB, NIR, SWIR / NDWI flood index)",
      connectionStatus: sentinelConfigured ? "configured" : "not_configured",
      endpoint: "https://sh.dataspace.copernicus.eu",
      note: sentinelConfigured
        ? "Credentials stored on server. Live Copernicus OAuth acquisition is not enabled; public STAC search remains available."
        : "Not configured. Use open STAC search; authenticated Copernicus optical acquisition is not enabled.",
    },
    {
      id: "isro-bhuvan",
      name: "ISRO Bhuvan Earth Observation",
      modality: "Authorized Indian Regional Satellite & Thematic Layers",
      connectionStatus: bhuvanEndpoint && bhuvanKey ? "configured" : "not_configured",
      endpoint: bhuvanEndpoint ? publicEndpoint(bhuvanEndpoint) : "Not configured",
      note:
        bhuvanEndpoint && bhuvanKey
          ? "Credentials configured. The built-in live search currently uses the public STAC endpoint."
          : "Not configured. Subject to authorized ISRO Bhuvan access and licensing credentials.",
    },
    {
      id: "stac-open",
      name: "Open STAC Catalog (Earth Search)",
      modality: "Public Sentinel-2 L2A / Sentinel-1 STAC Metadata Index",
      connectionStatus: "configured",
      endpoint: publicEndpoint(stacEndpoint),
      note: "Public STAC endpoint configured (does not require commercial keys; subject to network availability).",
    },
  ];
}

export async function searchStacCatalog(params: {
  bbox: [number, number, number, number];
  collections: string[];
  maxCloudCover: number;
  limit?: number;
}): Promise<{
  results: StacSearchResult[];
  status: "live_results" | "unreachable";
  message: string;
}> {
  const endpoint =
    (await getServerSetting("sentinelStacEndpoint")) || "https://earth-search.aws.element84.com/v1";
  const searchUrl = `${endpoint.replace(/\/$/, "")}/search`;

  try {
    const resp = await fetch(searchUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bbox: params.bbox,
        collections: params.collections,
        limit: Math.min(params.limit ?? 8, 20),
        query: {
          "eo:cloud_cover": { lte: params.maxCloudCover },
        },
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!resp.ok) {
      return {
        results: [],
        status: "unreachable",
        message: `STAC endpoint returned HTTP ${resp.status}. No synthetic scenes were fabricated.`,
      };
    }

    const data = (await resp.json()) as {
      features?: Array<{
        id: string;
        collection: string;
        bbox?: number[];
        properties?: { datetime?: string; "eo:cloud_cover"?: number };
        assets?: { thumbnail?: { href?: string }; visual?: { href?: string } };
      }>;
    };

    const results: StacSearchResult[] = (data.features || []).map((f) => ({
      id: f.id,
      collection: f.collection,
      datetime: f.properties?.datetime || "",
      cloudCover:
        typeof f.properties?.["eo:cloud_cover"] === "number"
          ? f.properties["eo:cloud_cover"]
          : null,
      bbox: f.bbox || null,
      assetPreviewUrl: f.assets?.thumbnail?.href || null,
      sourceMode: "LIVE_STAC_API",
    }));

    return {
      results,
      status: "live_results",
      message: `Retrieved ${results.length} real STAC scene(s) from ${publicEndpoint(endpoint)}.`,
    };
  } catch {
    return {
      results: [],
      status: "unreachable",
      message: "STAC catalog unreachable. Showing an honest empty state rather than fabricating satellite passes.",
    };
  }
}
