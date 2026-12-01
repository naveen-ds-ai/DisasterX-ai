import { Queue, type ConnectionOptions } from "bullmq";

export const ANALYSIS_QUEUE_NAME = "disasterx-analysis";

export interface AnalysisQueuePayload {
  jobId: string;
  userId: string;
  sourceType: "satellite" | "uav_image" | "uav_video";
  title: string;
  safeName: string;
  storedPath: string;
  detectedMime: string;
  size: number;
  intervalSeconds: number;
}

export function parseRedisConnection(redisUrl: string): ConnectionOptions {
  const parsed = new URL(redisUrl);
  if (parsed.protocol !== "redis:" && parsed.protocol !== "rediss:") {
    throw new Error("REDIS_URL must use redis:// or rediss://.");
  }
  if (!parsed.hostname) throw new Error("REDIS_URL must include a host.");

  const database = parsed.pathname.replace(/^\//, "");
  const db = database ? Number(database) : 0;
  if (!Number.isInteger(db) || db < 0) {
    throw new Error("REDIS_URL contains an invalid database number.");
  }

  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 6379,
    username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
    password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
    db,
    maxRetriesPerRequest: null,
    ...(parsed.protocol === "rediss:" ? { tls: {} } : {}),
  };
}

export function getRedisConnectionOptions(): ConnectionOptions {
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) throw new Error("REDIS_URL is required for background analysis jobs.");
  return parseRedisConnection(redisUrl);
}

let queue: Queue<AnalysisQueuePayload> | null = null;

export function isAnalysisQueueEnabled(): boolean {
  return Boolean(process.env.REDIS_URL);
}

export function getAnalysisQueue(): Queue<AnalysisQueuePayload> {
  if (!queue) {
    queue = new Queue<AnalysisQueuePayload>(ANALYSIS_QUEUE_NAME, {
      connection: getRedisConnectionOptions(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: "exponential", delay: 5000 },
        removeOnComplete: { count: 1000 },
        removeOnFail: { count: 5000 },
      },
    });
  }
  return queue;
}

export async function closeAnalysisQueue(): Promise<void> {
  if (!queue) return;
  const currentQueue = queue;
  queue = null;
  await currentQueue.close();
}
