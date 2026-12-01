import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { resetDbForTests, getDb } from "@/lib/db";
import {
  createSessionForUser,
  getSessionByRawToken,
  hashPassword,
  revokeSessionByToken,
  verifyPassword,
} from "@/lib/security/auth";
import { verifyCsrf } from "@/lib/security/csrf";
import {
  checkRateLimit,
  enforceRateLimit,
  getClientIp,
  resetRateLimitsForTests,
} from "@/lib/security/rate-limit";
import {
  decryptSecret,
  encryptSecret,
  getMasterKeyBytes,
  maskSecretPresence,
} from "@/lib/security/secrets";
import { detectMimeByMagicBytes, sanitizeFilename, validateAndSaveUpload } from "@/lib/security/upload";
import { createSupportChallenge, verifySupportChallenge } from "@/lib/security/captcha";

describe("Security Layer", () => {
  beforeEach(() => {
    process.env.DISASTERX_SESSION_SECRET = "unit-test-super-secret-master-key-1234";
    resetDbForTests(":memory:");
    resetRateLimitsForTests();
  });

  it("hashes and verifies passwords with scrypt", () => {
    const h = hashPassword("CosmicPass99");
    expect(h.startsWith("scrypt:")).toBe(true);
    expect(verifyPassword("CosmicPass99", h)).toBe(true);
    expect(verifyPassword("WrongPass99", h)).toBe(false);
  });

  it("creates, resolves, and revokes sessions cleanly", async () => {
    const db = getDb();
    db.prepare(
      "INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'admin', ?)"
    ).run("u1", "admin@test.local", "Admin", hashPassword("AdminPass1"), new Date().toISOString());

    const sess = await createSessionForUser("u1", "vitest");
    const resolved = await getSessionByRawToken(sess.rawToken);
    expect(resolved?.email).toBe("admin@test.local");
    expect(resolved?.role).toBe("admin");

    await revokeSessionByToken(sess.rawToken);
    expect(await getSessionByRawToken(sess.rawToken)).toBeNull();
  });

  it("enforces CSRF origin and double-submit token", () => {
    const user = {
      id: "u1",
      email: "a@b.com",
      name: "A",
      role: "user" as const,
      csrfToken: "expected-token-123",
    };

    const crossOriginReq = new NextRequest("http://localhost:3000/api/analyze", {
      method: "POST",
      headers: {
        origin: "https://evil.example",
        host: "localhost:3000",
        "x-csrf-token": "expected-token-123",
      },
    });
    expect(() => verifyCsrf(crossOriginReq, user)).toThrow(/Cross-origin/);

    const validReq = new NextRequest("http://localhost:3000/api/analyze", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        host: "localhost:3000",
        "x-csrf-token": "expected-token-123",
        cookie: "dx_csrf=expected-token-123",
      },
    });
    expect(() => verifyCsrf(validReq, user)).not.toThrow();
  });

  it("rejects state-changing requests without origin verification headers", () => {
    const req = new NextRequest("http://localhost:3000/api/analyze", {
      method: "POST",
    });

    expect(() => verifyCsrf(req)).toThrow(/Origin verification headers are required/);
  });

  it("blocks disguised uploads via magic-byte inspection and sanitizes filenames", () => {
    expect(sanitizeFilename("../../evil\\..\\payload.jpg")).toBe("payload.jpg");

    const fakeJpg = Buffer.from("<script>alert(1)</script>");
    expect(detectMimeByMagicBytes(fakeJpg, ".jpg")).toBeNull();

    const tmpUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), "dx-upload-test-"));
    process.env.DISASTERX_UPLOAD_DIR = tmpUploadDir;

    expect(() =>
      validateAndSaveUpload({
        buffer: fakeJpg,
        originalName: "../../shell.jpg",
        context: "media",
        subdir: "../escape",
      })
    ).toThrow(/signature/i);

    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
    const saved = validateAndSaveUpload({
      buffer: validPng,
      originalName: "aerial.png",
      context: "media",
      subdir: "job-1",
    });
    expect(saved.detectedMime).toBe("image/png");
    expect(fs.existsSync(saved.storedPath)).toBe(true);
    fs.rmSync(tmpUploadDir, { recursive: true, force: true });
  });

  it("encrypts/masks secrets and verifies anti-bot challenges", () => {
    const enc = encryptSecret("sk-live-secret-999");
    expect(enc).not.toContain("sk-live-secret-999");
    expect(decryptSecret(enc)).toBe("sk-live-secret-999");

    const masked = maskSecretPresence("sk-live-secret-999");
    expect(masked.configured).toBe(true);
    expect(masked.maskedPreview).not.toContain("sk-live");

    const ch = createSupportChallenge();
    const match = ch.question.match(/(\d+)\s*\+\s*(\d+)/);
    const sum = String(Number(match![1]) + Number(match![2]));
    expect(verifySupportChallenge(ch.token, sum)).toBe(true);
    expect(verifySupportChallenge(ch.token, "9999")).toBe(false);
  });

  it("enforces sliding-window rate limits", () => {
    expect(checkRateLimit("ip:1", 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit("ip:1", 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit("ip:1", 2, 60_000).allowed).toBe(false);
  });

  it("bounds the local rate-limit store", () => {
    for (let i = 0; i <= 5000; i += 1) {
      checkRateLimit(`ip:${i}`, 1, 60_000);
    }

    expect(checkRateLimit("ip:0", 1, 60_000).allowed).toBe(true);
  });

  it("uses only validated proxy IPs when trusted proxy mode is enabled", () => {
    const req = new NextRequest("http://localhost:3000/api/analyze", {
      headers: {
        "x-real-ip": "203.0.113.8",
        "x-forwarded-for": "198.51.100.10",
      },
    });
    const previousTrustProxy = process.env.DISASTERX_TRUST_PROXY;
    process.env.DISASTERX_TRUST_PROXY = "true";
    try {
      expect(getClientIp(req)).toBe("203.0.113.8");
      const invalidProxyReq = new NextRequest("http://localhost:3000/api/analyze", {
        headers: { "x-real-ip": "not-an-ip" },
      });
      expect(getClientIp(invalidProxyReq)).toBe("untrusted");
      process.env.DISASTERX_TRUST_PROXY = "false";
      expect(getClientIp(req)).toBe("untrusted");
    } finally {
      if (previousTrustProxy === undefined) delete process.env.DISASTERX_TRUST_PROXY;
      else process.env.DISASTERX_TRUST_PROXY = previousTrustProxy;
    }
  });

  it("requires a configured session secret in production", () => {
    const previousSessionSecret = process.env.DISASTERX_SESSION_SECRET;
    vi.stubEnv("NODE_ENV", "production");
    delete process.env.DISASTERX_SESSION_SECRET;

    try {
      expect(() => getMasterKeyBytes()).toThrow(/must be configured/);
      process.env.DISASTERX_SESSION_SECRET = "too-short";
      expect(() => getMasterKeyBytes()).toThrow(/must be configured/);
    } finally {
      vi.unstubAllEnvs();
      if (previousSessionSecret === undefined) delete process.env.DISASTERX_SESSION_SECRET;
      else process.env.DISASTERX_SESSION_SECRET = previousSessionSecret;
    }
  });

  it("requires Redis for production rate limiting", async () => {
    const previousRedisUrl = process.env.REDIS_URL;
    vi.stubEnv("NODE_ENV", "production");
    delete process.env.REDIS_URL;
    const req = new NextRequest("http://localhost:3000/api/analyze");

    try {
      await expect(enforceRateLimit(req, "test", 1, 60_000)).rejects.toThrow(
        /Distributed rate limiting must be configured/
      );
    } finally {
      vi.unstubAllEnvs();
      if (previousRedisUrl === undefined) delete process.env.REDIS_URL;
      else process.env.REDIS_URL = previousRedisUrl;
    }
  });
});
