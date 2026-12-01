import { Worker } from "bullmq";
import { closeDb } from "@/lib/db";
import {
  markAnalysisJobFailed,
  markAnalysisJobQueued,
  processAnalysisMedia,
} from "@/lib/analysis/process-media";
import {
  ANALYSIS_QUEUE_NAME,
  getRedisConnectionOptions,
  type AnalysisQueuePayload,
} from "@/lib/jobs/queue";
import { closePostgresPool } from "@/lib/storage/postgres";

if (!process.env.REDIS_URL) {
  throw new Error("REDIS_URL must be configured before starting the analysis worker.");
}

const worker = new Worker<AnalysisQueuePayload>(
  ANALYSIS_QUEUE_NAME,
  async (job) => {
    try {
      return await processAnalysisMedia(job.data);
    } catch (error) {
      const attempts = Number(job.opts.attempts || 1);
      if (job.attemptsMade + 1 >= attempts) {
        await markAnalysisJobFailed(job.data.jobId);
      } else {
        await markAnalysisJobQueued(job.data.jobId);
      }
      throw error;
    }
  },
  {
    connection: getRedisConnectionOptions(),
    concurrency: 2,
    lockDuration: 10 * 60 * 1000,
  }
);

worker.on("completed", (job) => {
  console.info(`[DisasterX Worker] Analysis job ${job.id} completed.`);
});

worker.on("failed", (job) => {
  if (job) console.error(`[DisasterX Worker] Analysis job ${job.id} attempt failed.`);
});

console.info("[DisasterX Worker] Listening for analysis jobs.");

let closing = false;
async function shutdown(): Promise<void> {
  if (closing) return;
  closing = true;
  await worker.close();
  closeDb();
  await closePostgresPool();
  process.exit(0);
}

process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
