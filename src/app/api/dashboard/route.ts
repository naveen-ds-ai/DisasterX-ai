import { NextRequest, NextResponse } from "next/server";
import { getAppDb } from "@/lib/storage/app-db";
import { getUserFromRequest } from "@/lib/security/auth";
import { safeErrorResponse } from "@/lib/security/errors";

export async function GET(req: NextRequest) {
  try {
    const user = await getUserFromRequest(req);
    const db = await getAppDb();

    const resources = await db
      .prepare("SELECT * FROM resources")
      .all() as Array<{ id: string; resource_type: string; available_units: number; capacity: number; is_sample: number }>;

    if (!user) {
      return NextResponse.json({
        authenticated: false,
        hasRealAnalysis: false,
        isSampleData: true,
        kpis: {
          totalDetections: 0,
          affectedBuildings: 0,
          identifiedPeople: 0,
          detectedVehicles: 0,
          floodedRegions: 0,
          blockedRoads: 0,
          estimatedAffectedAreaSqKm: 0,
          jobsCount: 0,
        },
        classDistribution: [],
        agentStatuses: [],
        recentJobs: [],
        samplePreviewNote:
          "Sign in and run an analysis on Satellite or UAV media to populate live database metrics. Zero fabricated metrics are shown.",
        resourcesSummary: {
          totalFacilities: resources.length,
          allSampleInventory: resources.every((r) => r.is_sample === 1),
        },
      });
    }

    const isPrivileged = user.role === "admin" || user.role === "analyst";
    const jobs = await (
      isPrivileged
        ? db
            .prepare(
              `SELECT id, title, source_type, mode, status, hitl_status, summary_json, created_at
               FROM analysis_jobs ORDER BY created_at DESC LIMIT 20`
            )
            .all()
        : db
            .prepare(
              `SELECT id, title, source_type, mode, status, hitl_status, summary_json, created_at
               FROM analysis_jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`
            )
            .all(user.id)
    ) as Array<{
      id: string;
      title: string;
      source_type: string;
      mode: string;
      status: string;
      hitl_status: string;
      summary_json: string;
      created_at: string;
    }>;

    if (jobs.length === 0) {
      return NextResponse.json({
        authenticated: true,
        hasRealAnalysis: false,
        isSampleData: true,
        kpis: {
          totalDetections: 0,
          affectedBuildings: 0,
          identifiedPeople: 0,
          detectedVehicles: 0,
          floodedRegions: 0,
          blockedRoads: 0,
          estimatedAffectedAreaSqKm: 0,
          jobsCount: 0,
        },
        classDistribution: [],
        agentStatuses: [],
        recentJobs: [],
        samplePreviewNote:
          "No analyses executed yet for your account. Upload satellite or UAV imagery to populate real metrics.",
        resourcesSummary: {
          totalFacilities: resources.length,
          allSampleInventory: resources.every((r) => r.is_sample === 1),
        },
      });
    }

    const jobIds = jobs.map((j) => j.id);
    const placeholders = jobIds.map(() => "?").join(",");

    const classRows = await db
      .prepare(
        `SELECT object_class, COUNT(*) as count, AVG(confidence) as avg_conf
         FROM detections WHERE job_id IN (${placeholders})
         GROUP BY object_class`
      )
      .all(...jobIds) as Array<{ object_class: string; count: number; avg_conf: number }>;

    const countMap = new Map<string, number>();
    let totalDetections = 0;
    for (const r of classRows) {
      const count = Number(r.count);
      countMap.set(r.object_class, count);
      totalDetections += count;
    }

    let estimatedArea = 0;
    for (const j of jobs) {
      try {
        const s = JSON.parse(j.summary_json) as { estimatedAffectedAreaSqKm?: number };
        estimatedArea += Number(s.estimatedAffectedAreaSqKm || 0);
      } catch {
        // ignore parse errors
      }
    }

    const latestJobId = jobs[0].id;
    const latestAgents = await db
      .prepare(
        `SELECT agent_name, step_order, status, started_at, completed_at
         FROM agent_runs WHERE job_id = ? ORDER BY step_order ASC`
      )
      .all(latestJobId);

    return NextResponse.json({
      authenticated: true,
      hasRealAnalysis: true,
      isSampleData: jobs.every((j) => j.mode === "DEMO_MODE"),
      kpis: {
        totalDetections,
        affectedBuildings: countMap.get("Damaged structures") || 0,
        identifiedPeople: countMap.get("People") || 0,
        detectedVehicles: countMap.get("Vehicles") || 0,
        floodedRegions: countMap.get("Flooded regions") || 0,
        blockedRoads: countMap.get("Blocked roads") || 0,
        estimatedAffectedAreaSqKm: Number(estimatedArea.toFixed(3)),
        jobsCount: jobs.length,
      },
      classDistribution: classRows.map((r) => ({
        objectClass: r.object_class,
        count: Number(r.count),
        avgConfidence: Number((r.avg_conf || 0).toFixed(2)),
      })),
      agentStatuses: latestAgents,
      recentJobs: jobs.map((j) => ({
        id: j.id,
        title: j.title,
        sourceType: j.source_type,
        mode: j.mode,
        status: j.status,
        hitlStatus: j.hitl_status,
        createdAt: j.created_at,
      })),
      resourcesSummary: {
        totalFacilities: resources.length,
        allSampleInventory: resources.every((r) => r.is_sample === 1),
      },
    });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
