import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getSatelliteProvidersStatus,
  searchStacCatalog,
} from "@/lib/satellite/providers";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { safeErrorResponse } from "@/lib/security/errors";

const searchSchema = z.object({
  bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  collections: z.array(z.string().min(1).max(80)).min(1).max(4),
  maxCloudCover: z.number().min(0).max(100).default(35),
});

export async function GET() {
  return NextResponse.json({
    providers: await getSatelliteProvidersStatus(),
  });
}

export async function POST(req: NextRequest) {
  try {
    await enforceRateLimit(req, "satellite-search", 20, 60_000);
    const body = await req.json();
    const parsed = searchSchema.parse(body);

    const searchRes = await searchStacCatalog({
      bbox: parsed.bbox,
      collections: parsed.collections,
      maxCloudCover: parsed.maxCloudCover,
    });

    return NextResponse.json({
      providers: await getSatelliteProvidersStatus(),
      ...searchRes,
    });
  } catch (err) {
    return safeErrorResponse(err);
  }
}
