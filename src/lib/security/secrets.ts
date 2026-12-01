import crypto from "node:crypto";

/**
 * Server-only secret resolution and encryption helper.
 * Never imported by client components; secrets are write-only from Admin Settings.
 */

const EPHEMERAL_FALLBACK = crypto.randomBytes(32).toString("hex");
let warnedMissingSecret = false;

export function getMasterKeyBytes(): Buffer {
  const raw = process.env.DISASTERX_SESSION_SECRET;
  if (!raw || raw.length < 16) {
    if (!warnedMissingSecret && process.env.NODE_ENV !== "test") {
      warnedMissingSecret = true;
      console.warn(
        "[DisasterX Security] DISASTERX_SESSION_SECRET is not set (or <16 chars). Using ephemeral key for this process."
      );
    }
    return crypto.createHash("sha256").update(EPHEMERAL_FALLBACK).digest();
  }
  return crypto.createHash("sha256").update(raw).digest();
}

export function encryptSecret(plaintext: string): string {
  const key = getMasterKeyBytes();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptSecret(stored: string): string | null {
  if (!stored) return null;
  if (!stored.startsWith("enc:v1:")) {
    return stored;
  }
  const parts = stored.split(":");
  if (parts.length !== 5) return null;
  try {
    const key = getMasterKeyBytes();
    const iv = Buffer.from(parts[2], "base64");
    const tag = Buffer.from(parts[3], "base64");
    const ciphertext = Buffer.from(parts[4], "base64");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}

export function maskSecretPresence(value: string | null | undefined): {
  configured: boolean;
  maskedPreview: string | null;
} {
  if (!value || value.trim().length === 0) {
    return { configured: false, maskedPreview: null };
  }
  // Never expose actual secret characters beyond safe fixed placeholder
  return { configured: true, maskedPreview: "•••••••••••• (configured)" };
}

export function getSecretSourceInfo(): {
  backend: "gcp-secret-manager" | "environment-and-encrypted-store";
  gcpProjectId: string | null;
} {
  const gcpEnabled = process.env.GCP_SECRET_MANAGER_ENABLED === "true";
  return {
    backend: gcpEnabled ? "gcp-secret-manager" : "environment-and-encrypted-store",
    gcpProjectId: gcpEnabled ? process.env.GCP_PROJECT_ID || null : null,
  };
}
