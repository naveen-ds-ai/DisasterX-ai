import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDbForTests } from "@/lib/db";
import { runDisasterInference } from "@/lib/cv/detector";
import { georeferenceDetections } from "@/lib/geo/georeference";
import { runMultiAgentPipeline } from "@/lib/agents/orchestrator";

describe("8-Agent Orchestrator & Honesty Fallback", () => {
  beforeEach(() => {
    delete process.env.DISASTERX_CV_PROVIDER;
    delete process.env.DISASTERX_CV_API_KEY;
    delete process.env.DISASTERX_MULTIMODAL_API_KEY;
    resetDbForTests(":memory:");
  });

  it("defaults transparently to DEMO_MODE when no CV provider is configured", async () => {
    const res = await runDisasterInference({
      imagePaths: [],
      filename: "flood_pass.png",
      sourceType: "uav_image",
      intervalSeconds: 2,
    });
    expect(res.mode).toBe("DEMO_MODE");
    expect(res.limitations).toContain("DEMO MODE");
    expect(res.detections.length).toBeGreaterThan(0);
  });

  it("runs all 8 agents and enforces pending_review HITL gate", async () => {
    const db = getDb();
    const now = new Date().toISOString();
    db.prepare(
      "INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'analyst', ?)"
    ).run("u-analyst", "analyst@test.local", "Analyst", "scrypt:a:b", now);

    db.prepare(
      `INSERT INTO analysis_jobs (
        id, user_id, title, source_type, filename, file_path, file_mime, file_size,
        mode, status, metadata_json, georef_json, summary_json, hitl_status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DEMO_MODE', 'processing', '{}', '{}', '{}', 'pending_review', ?, ?)`
    ).run("job-1", "u-analyst", "Test Flood", "uav_image", "img.png", "/tmp/img.png", "image/png", 1024, now, now);

    const inference = await runDisasterInference({
      imagePaths: [],
      filename: "img.png",
      sourceType: "uav_image",
      intervalSeconds: 2,
    });
    const georef = georeferenceDetections(inference.detections, {});

    const { summary } = await runMultiAgentPipeline({
      jobId: "job-1",
      sourceType: "uav_image",
      mode: inference.mode,
      limitations: inference.limitations,
      detections: georef.records,
      uavMetadata: null,
      geoTiffMetadata: null,
    });

    const agents = db
      .prepare("SELECT step_order, agent_name, status FROM agent_runs WHERE job_id = ? ORDER BY step_order ASC")
      .all("job-1") as Array<{ step_order: number; agent_name: string; status: string }>;

    expect(agents).toHaveLength(8);
    expect(agents[6].agent_name).toBe("Emergency Response Agent");
    expect(agents[6].status).toBe("awaiting_approval");
    expect(summary.officialInstructionsNotice).toBeTruthy();
  });
});
