import crypto from "node:crypto";
import { isIP } from "node:net";
import Redis from "ioredis";
import { NextRequest } from "next/server";
import { AppError } from "@/lib/security/errors";

interface RateBucket {
  timestamps: number[];
}

const store = new Map<string, RateBucket>();
const MAX_LOCAL_BUCKETS = 5000;
const RATE_LIMIT_SCRIPT = `
  redis.call("ZREMRANGEBYSCORE", KEYS[1], "-inf", ARGV[1])
  local count = redis.call("ZCARD", KEYS[1])
  if count >= tonumber(ARGV[2]) then
    local oldest = redis.call("ZRANGE", KEYS[1], 0, 0, "WITHSCORES")
    return {0, tonumber(oldest[2]) + tonumber(ARGV[3])}
  end
  redis.call("ZADD", KEYS[1], ARGV[4], ARGV[5])
  redis.call("PEXPIRE", KEYS[1], ARGV[3])
  return {1, tonumber(ARGV[4]) + tonumber(ARGV[3])}
`;
let redisClient: Redis | null = null;

export function getClientIp(req: NextRequest): string {
  if (process.env.DISASTERX_TRUST_PROXY !== "true") return "untrusted";
  const proxyIp = req.headers.get("x-real-ip")?.trim();
  return proxyIp && isIP(proxyIp) ? proxyIp : "untrusted";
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

  if (store.size > MAX_LOCAL_BUCKETS) {
    for (const [k, v] of store.entries()) {
      if (v.timestamps.every((t) => t <= windowStart)) {
        store.delete(k);
      }
    }
    while (store.size > MAX_LOCAL_BUCKETS) {
      const oldestKey = store.keys().next().value;
      if (oldestKey === undefined) break;
      store.delete(oldestKey);
    }
  }

  return {
    allowed: true,
    remaining: maxRequests - bucket.timestamps.length,
    resetAt: now + windowMs,
  };
}

function getRedisClient(): Redis | null {
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) return null;
  if (!redisClient) {
    try {
      redisClient = new Redis(redisUrl, {
        connectTimeout: 2500,
        enableOfflineQueue: false,
        maxRetriesPerRequest: 1,
      });
      redisClient.on("error", () => {
        // Request handlers return a generic service error without exposing connection details.
      });
    } catch {
      throw new AppError("Rate limiting is unavailable.", 503, "RATE_LIMIT_UNAVAILABLE");
    }
  }
  return redisClient;
}

export async function enforceRateLimit(
  req: NextRequest,
  scope: string,
  maxRequests: number,
  windowMs: number
): Promise<void> {
  if (process.env.NODE_ENV === "production" && !process.env.REDIS_URL) {
    throw new AppError(
      "Distributed rate limiting must be configured before production traffic is accepted.",
      503,
      "RATE_LIMIT_UNAVAILABLE"
    );
  }

  const ip = getClientIp(req);
  const client = getRedisClient();
  if (client) {
    const now = Date.now();
    try {
      const result = await client.eval(
        RATE_LIMIT_SCRIPT,
        1,
        `disasterx:rate-limit:${scope}:${ip}`,
        String(now - windowMs),
        String(maxRequests),
        String(windowMs),
        String(now),
        crypto.randomUUID()
      ) as [number, number];
      if (Number(result[0]) === 0) {
        throw new AppError(
          "Rate limit exceeded. Please wait before retrying.",
          429,
          "RATE_LIMITED"
        );
      }
      return;
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError("Rate limiting is unavailable.", 503, "RATE_LIMIT_UNAVAILABLE");
    }
  }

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
