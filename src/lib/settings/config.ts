import { getAppDb } from "@/lib/storage/app-db";
import {
  decryptSecret,
  encryptSecret,
  getSecretSourceInfo,
  maskSecretPresence,
} from "@/lib/security/secrets";

const SETTING_ENV_MAP: Record<string, { env: string; isSecret: boolean }> = {
  cvProvider: { env: "DISASTERX_CV_PROVIDER", isSecret: false },
  cvEndpoint: { env: "DISASTERX_CV_ENDPOINT", isSecret: false },
  cvApiKey: { env: "DISASTERX_CV_API_KEY", isSecret: true },
  multimodalApiKey: { env: "DISASTERX_MULTIMODAL_API_KEY", isSecret: true },
  multimodalModel: { env: "DISASTERX_MULTIMODAL_MODEL", isSecret: false },
  sentinelClientId: { env: "SENTINEL_CLIENT_ID", isSecret: false },
  sentinelClientSecret: { env: "SENTINEL_CLIENT_SECRET", isSecret: true },
  sentinelStacEndpoint: { env: "SENTINEL_STAC_ENDPOINT", isSecret: false },
  isroBhuvanEndpoint: { env: "ISRO_BHUVAN_ENDPOINT", isSecret: false },
  isroBhuvanApiKey: { env: "ISRO_BHUVAN_API_KEY", isSecret: true },
  uavLiveStreamUrl: { env: "UAV_LIVE_STREAM_URL", isSecret: false },
  uavStreamToken: { env: "UAV_STREAM_TOKEN", isSecret: true },
  mapProvider: { env: "MAP_PROVIDER", isSecret: false },
  mapTileUrl: { env: "MAP_TILE_URL", isSecret: false },
  emailProvider: { env: "EMAIL_PROVIDER", isSecret: false },
  supportFromEmail: { env: "SUPPORT_FROM_EMAIL", isSecret: false },
  supportReplyToEmail: { env: "SUPPORT_REPLY_TO_EMAIL", isSecret: false },
  resendApiKey: { env: "RESEND_API_KEY", isSecret: true },
  sendgridApiKey: { env: "SENDGRID_API_KEY", isSecret: true },
  smtpHost: { env: "SMTP_HOST", isSecret: false },
  smtpPort: { env: "SMTP_PORT", isSecret: false },
  smtpSecure: { env: "SMTP_SECURE", isSecret: false },
  smtpUser: { env: "SMTP_USER", isSecret: false },
  smtpPass: { env: "SMTP_PASS", isSecret: true },
};

export type SettingKey = keyof typeof SETTING_ENV_MAP;

export async function getServerSetting(key: SettingKey): Promise<string | null> {
  const meta = SETTING_ENV_MAP[key];
  const db = await getAppDb();
  const row = await db
    .prepare("SELECT value, is_secret FROM system_settings WHERE key = ?")
    .get<{ value: string; is_secret: number }>(key);

  if (row && row.value) {
    if (row.is_secret === 1) {
      const dec = decryptSecret(row.value);
      if (dec) return dec;
    } else {
      return row.value;
    }
  }

  const envVal = process.env[meta.env];
  return envVal && envVal.trim().length > 0 ? envVal.trim() : null;
}

export async function setServerSetting(
  key: SettingKey,
  rawValue: string,
  actorEmail: string
): Promise<void> {
  const meta = SETTING_ENV_MAP[key];
  const db = await getAppDb();
  const now = new Date().toISOString();
  const trimmed = rawValue.trim();

  if (!trimmed) {
    await db.prepare("DELETE FROM system_settings WHERE key = ?").run(key);
    return;
  }

  const storedValue = meta.isSecret ? encryptSecret(trimmed) : trimmed;
  await db.prepare(
    `INSERT INTO system_settings (key, value, is_secret, updated_by, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET
       value = excluded.value,
       is_secret = excluded.is_secret,
       updated_by = excluded.updated_by,
       updated_at = excluded.updated_at`
  ).run(key, storedValue, meta.isSecret ? 1 : 0, actorEmail, now);
}

export async function getPublicSafeSettingsSummary() {
  const secretSource = getSecretSourceInfo();
  const [
    cvProviderValue,
    cvEndpoint,
    cvApiKey,
    multimodalApiKey,
    multimodalModelValue,
    emailProviderValue,
    supportFromEmail,
    supportReplyToEmail,
    sentinelClientId,
    sentinelClientSecret,
    sentinelStacEndpoint,
    isroBhuvanEndpoint,
    isroBhuvanApiKey,
    uavLiveStreamUrl,
    mapProviderValue,
    mapTileUrlValue,
    resendApiKey,
    sendgridApiKey,
    smtpHost,
    smtpPortValue,
    smtpSecureValue,
    smtpUser,
    smtpPass,
  ] = await Promise.all([
    getServerSetting("cvProvider"),
    getServerSetting("cvEndpoint"),
    getServerSetting("cvApiKey"),
    getServerSetting("multimodalApiKey"),
    getServerSetting("multimodalModel"),
    getServerSetting("emailProvider"),
    getServerSetting("supportFromEmail"),
    getServerSetting("supportReplyToEmail"),
    getServerSetting("sentinelClientId"),
    getServerSetting("sentinelClientSecret"),
    getServerSetting("sentinelStacEndpoint"),
    getServerSetting("isroBhuvanEndpoint"),
    getServerSetting("isroBhuvanApiKey"),
    getServerSetting("uavLiveStreamUrl"),
    getServerSetting("mapProvider"),
    getServerSetting("mapTileUrl"),
    getServerSetting("resendApiKey"),
    getServerSetting("sendgridApiKey"),
    getServerSetting("smtpHost"),
    getServerSetting("smtpPort"),
    getServerSetting("smtpSecure"),
    getServerSetting("smtpUser"),
    getServerSetting("smtpPass"),
  ]);
  const cvProvider = cvProviderValue || "none";
  const emailProvider = emailProviderValue || "none";

  return {
    secretStorage: secretSource,
    ai: {
      cvProvider,
      cvEndpointConfigured: Boolean(cvEndpoint),
      cvEndpoint: cvEndpoint || "",
      cvApiKeyStatus: maskSecretPresence(cvApiKey),
      multimodalModel: multimodalModelValue || "",
      multimodalApiKeyStatus: maskSecretPresence(multimodalApiKey),
      inferenceMode:
        cvProvider !== "none" && (cvApiKey || multimodalApiKey || cvEndpoint)
          ? "CONFIGURED"
          : "DEMO_MODE",
    },
    satellite: {
      sentinelClientIdConfigured: Boolean(sentinelClientId),
      sentinelClientSecretStatus: maskSecretPresence(sentinelClientSecret),
      sentinelStacEndpoint:
        sentinelStacEndpoint || "https://earth-search.aws.element84.com/v1",
      isroBhuvanEndpoint: isroBhuvanEndpoint || "",
      isroBhuvanApiKeyStatus: maskSecretPresence(isroBhuvanApiKey),
    },
    uav: {
      uavLiveStreamUrlConfigured: Boolean(uavLiveStreamUrl),
      uavLiveStreamUrl: uavLiveStreamUrl || "",
    },
    mapping: {
      mapProvider: mapProviderValue || "esri-world-imagery",
      mapTileUrl:
        mapTileUrlValue ||
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    },
    email: {
      emailProvider,
      supportFromEmail: supportFromEmail || "",
      supportReplyToEmail: supportReplyToEmail || "",
      supportEmailVerified: Boolean(supportFromEmail && emailProvider !== "none"),
      resendApiKeyStatus: maskSecretPresence(resendApiKey),
      sendgridApiKeyStatus: maskSecretPresence(sendgridApiKey),
      smtpHost: smtpHost || "",
      smtpPort: smtpPortValue || "587",
      smtpSecure: smtpSecureValue === "true",
      smtpUser: smtpUser || "",
      smtpPassStatus: maskSecretPresence(smtpPass),
    },
  };
}
