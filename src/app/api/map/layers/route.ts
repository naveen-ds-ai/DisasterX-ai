import { NextRequest, NextResponse } from "next/server";
import { getAppDb } from "@/lib/storage/app-db";
import { getUserFromRequest } from "@/lib/security/auth";
import { getServerSetting } from "@/lib/settings/config";
import { safeErrorResponse } from "@/lib/security/errors";

export async function GET(req: NextRequest) {
  try {
    const user = await getUserFromRequest(req);
    const db = await getAppDb();

    const resources = await db
      .prepare("SELECT * FROM resources ORDER BY resource_type ASC, name ASC")
      .all();

    let detections: Array<Record<string, unknown>> = [];
    if (user) {
      const jobId = req.nextUrl.searchParams.get("jobId");
      const isPrivileged = user.role === "admin" || user.role === "analyst";

      if (jobId) {
        const job = await db
          .prepare("SELECT id, user_id FROM analysis_jobs WHERE id = ?")
          .get(jobId) as { id: string; user_id: string } | undefined;
        if (job && (isPrivileged || job.user_id === user.id)) {
          detections = await db
            .prepare(
              `SELECT d.*, j.title as job_title, j.mode as inference_mode
               FROM detections d
               JOIN analysis_jobs j ON j.id = d.job_id
               WHERE d.job_id = ? AND d.lat IS NOT NULL AND d.lon IS NOT NULL
               LIMIT 300`
            )
            .all(jobId) as Array<Record<string, unknown>>;
        }
      } else {
        detections = await (
          isPrivileged
            ? db
                .prepare(
                  `SELECT d.*, j.title as job_title, j.mode as inference_mode
                   FROM detections d
                   JOIN analysis_jobs j ON j.id = d.job_id
                   WHERE d.lat IS NOT NULL AND d.lon IS NOT NULL
                   ORDER BY d.created_at DESC LIMIT 300`
                )
                .all()
            : db
                .prepare(
                  `SELECT d.*, j.title as job_title, j.mode as inference_mode
                   FROM detections d
                   JOIN analysis_jobs j ON j.id = d.job_id
                   WHERE j.user_id = ? AND d.lat IS NOT NULL AND d.lon IS NOT NULL
                   ORDER BY d.created_at DESC LIMIT 300`
                )
                .all(user.id)
        ) as Array<Record<string, unknown>>;
      }
    }

    const [configuredMapProvider, configuredMapTileUrl] = await Promise.all([
      getServerSetting("mapProvider"),
      getServerSetting("mapTileUrl"),
    ]);
    const mapProvider = configuredMapProvider || "esri-world-imagery";
    const mapTileUrl =
      configuredMapTileUrl ||
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

    return NextResponse.json(
      {
        mapConfig: {
          provider: mapProvider,
          tileUrl: mapTileUrl,
          attribution: mapTileUrl.includes("arcgisonline.com")
            ? "Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community"
            : "&copy; OpenStreetMap contributors",
        },
        resources,
        detections,
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
        },
      }
    );
  } catch (err) {
    return safeErrorResponse(err);
  }
}
