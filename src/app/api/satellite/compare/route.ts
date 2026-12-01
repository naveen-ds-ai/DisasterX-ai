import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth";
import { verifyCsrf } from "@/lib/security/csrf";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { AppError, safeErrorResponse } from "@/lib/security/errors";
import {
  computeTemporalChangeSummary,
  parseGeoTiffBuffer,
} from "@/lib/satellite/geotiff-parser";

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    verifyCsrf(req, user);
    await enforceRateLimit(req, "satellite-compare", 15, 60_000);

    const formData = await req.formData();
    const beforeFile = formData.get("before");
    const afterFile = formData.get("after");
    const cloudCover = Number(formData.get("cloudCover") || 0);

    if (!(beforeFile instanceof File) || !(afterFile instanceof File)) {
      throw new AppError("Both before and after GeoTIFF/TIFF files are required.", 400, "MISSING_FILES");
    }

    const beforeBuf = Buffer.from(await beforeFile.arrayBuffer());
    const afterBuf = Buffer.from(await afterFile.arrayBuffer());

    const beforeMeta = await parseGeoTiffBuffer(beforeBuf);
    const afterMeta = await parseGeoTiffBuffer(afterBuf);

    const temporalChange = computeTemporalChangeSummary({
      beforeMeanIntensity: beforeMeta.meanIntensity,
      afterMeanIntensity: afterMeta.meanIntensity,
      cloudCoverPercent: Number.isFinite(cloudCover) ? cloudCover : 0,
    });

    return NextResponse.json({
      before: beforeMeta,
      after: afterMeta,
      temporalChange,
    });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
