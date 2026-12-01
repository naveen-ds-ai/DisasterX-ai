import { NextResponse } from "next/server";
import { getServerSetting } from "@/lib/settings/config";
import { checkFfmpegAvailability } from "@/lib/cv/video";

export async function GET() {
  const streamUrl = await getServerSetting("uavLiveStreamUrl");
  const ffmpeg = await checkFfmpegAvailability();

  if (!streamUrl) {
    return NextResponse.json({
      configured: false,
      connectionStatus: "not_configured",
      ffmpeg,
      message:
        "No UAV live-stream endpoint configured. Configure UAV_LIVE_STREAM_URL in Admin Settings to enable verified stream probing.",
    });
  }

  let reachable = false;
  let probeStatus = "unreachable";
  try {
    const res = await fetch(streamUrl, {
      method: "HEAD",
      signal: AbortSignal.timeout(4000),
    });
    reachable = res.ok;
    probeStatus = res.ok ? "connected" : `http_${res.status}`;
  } catch {
    reachable = false;
    probeStatus = "offline";
  }

  return NextResponse.json({
    configured: true,
    connectionStatus: reachable ? "connected" : "offline",
    probeStatus,
    ffmpeg,
    message: reachable
      ? "Verified active connection to configured UAV stream endpoint."
      : "UAV stream endpoint is configured but currently offline or unreachable.",
  });
}
