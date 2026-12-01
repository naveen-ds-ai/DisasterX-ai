import { NextRequest } from "next/server";
import { AppError } from "@/lib/security/errors";

interface RateBucket {
  timestamps: number[];
}

const store = new Map<string, RateBucket>();

export function getClientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    return fwd.split(",")[0].trim();
  }
  return req.headers.get("x-real-ip") || "127.0.0.1";
}

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const windowStart = now - windowMs;
  const bucket = store.get(key) || { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => t > windowStart);

  if (bucket.timestamps.length >= maxRequests) {
    const oldest = bucket.timestamps[0] ?? now;
    store.set(key, bucket);
    return {
      allowed: false,
      remaining: 0,
      resetAt: oldest + windowMs,
    };
  }

  bucket.timestamps.push(now);
  store.set(key, bucket);

  // Prevent unbounded memory growth
  if (store.size > 5000) {
    for (const [k, v] of store.entries()) {
      if (v.timestamps.every((t) => t <= windowStart)) {
        store.delete(k);
      }
    }
  }

  return {
    allowed: true,
    remaining: maxRequests - bucket.timestamps.length,
    resetAt: now + windowMs,
  };
}

export function enforceRateLimit(
  req: NextRequest,
  scope: string,
  maxRequests: number,
  windowMs: number
): void {
  const ip = getClientIp(req);
  const res = checkRateLimit(`${scope}:${ip}`, maxRequests, windowMs);
  if (!res.allowed) {
    throw new AppError(
      "Rate limit exceeded. Please wait before retrying.",
      429,
      "RATE_LIMITED"
    );
  }
}

export function resetRateLimitsForTests(): void {
  store.clear();
}
