import crypto from "node:crypto";
import { getMasterKeyBytes } from "@/lib/security/secrets";

/**
 * Generates a signed, short-lived server-verified math challenge for public form spam/bot defense.
 */
export function createSupportChallenge(): { question: string; token: string } {
  const a = crypto.randomInt(2, 15);
  const b = crypto.randomInt(2, 15);
  const expiresAt = Date.now() + 1000 * 60 * 15; // 15 minutes
  const payload = `${a + b}:${expiresAt}`;
  const sig = crypto
    .createHmac("sha256", getMasterKeyBytes())
    .update(payload)
    .digest("hex");
  const token = Buffer.from(`${payload}:${sig}`).toString("base64url");
  return {
    question: `What is ${a} + ${b}?`,
    token,
  };
}

export function verifySupportChallenge(token: string | undefined, answer: string | undefined): boolean {
  if (!token || !answer) return false;
  try {
    const decoded = Buffer.from(token, "base64url").toString("utf8");
    const parts = decoded.split(":");
    if (parts.length !== 3) return false;
    const [expectedSum, expiresStr, sig] = parts;
    const expiresAt = Number(expiresStr);
    if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) {
      return false;
    }
    const expectedSig = crypto
      .createHmac("sha256", getMasterKeyBytes())
      .update(`${expectedSum}:${expiresStr}`)
      .digest("hex");

    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return false;
    }
    return answer.trim() === expectedSum;
  } catch {
    return false;
  }
}
