import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const WINGET_FFMPEG_DEFAULT =
  "C:\\Users\\Naveen\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg.Shared_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-9.0.2-full_build-shared\\bin\\ffmpeg.exe";

export function resolveFfmpegPath(): string | null {
  const configured = process.env.FFMPEG_PATH;
  if (configured && fs.existsSync(configured)) {
    return configured;
  }
  if (process.platform === "win32" && fs.existsSync(WINGET_FFMPEG_DEFAULT)) {
    return WINGET_FFMPEG_DEFAULT;
  }
  return "ffmpeg";
}

export async function checkFfmpegAvailability(): Promise<{
  available: boolean;
  version: string | null;
}> {
  const bin = resolveFfmpegPath();
  if (!bin) return { available: false, version: null };
  try {
    const { stdout } = await execFileAsync(bin, ["-version"], { timeout: 4000 });
    const firstLine = stdout.split(/\r?\n/)[0]?.trim() || "ffmpeg available";
    return { available: true, version: firstLine };
  } catch {
    return { available: false, version: null };
  }
}

export interface ExtractedFrame {
  frameIndex: number;
  timestampSec: number;
  filePath: string;
}

export async function extractVideoFrames(params: {
  videoPath: string;
  outputDir: string;
  intervalSeconds: number;
  maxFrames?: number;
}): Promise<{
  frames: ExtractedFrame[];
  ffmpegAvailable: boolean;
  note: string;
}> {
  const interval = Math.min(Math.max(Number(params.intervalSeconds) || 2, 0.5), 30);
  const maxFrames = Math.min(Math.max(params.maxFrames ?? 12, 1), 30);
  const bin = resolveFfmpegPath();

  if (!fs.existsSync(params.outputDir)) {
    fs.mkdirSync(params.outputDir, { recursive: true });
  }

  if (!bin) {
    return {
      frames: [],
      ffmpegAvailable: false,
      note: "FFmpeg binary not configured or unavailable on host.",
    };
  }

  try {
    const pattern = path.join(params.outputDir, "frame-%03d.jpg");
    await execFileAsync(
      bin,
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        params.videoPath,
        "-vf",
        `fps=1/${interval}`,
        "-frames:v",
        String(maxFrames),
        "-q:v",
        "3",
        pattern,
      ],
      { timeout: 30000 }
    );

    const files = fs
      .readdirSync(params.outputDir)
      .filter((f) => f.startsWith("frame-") && f.endsWith(".jpg"))
      .sort();

    const frames: ExtractedFrame[] = files.map((file, idx) => ({
      frameIndex: idx,
      timestampSec: Number((idx * interval).toFixed(2)),
      filePath: path.join(params.outputDir, file),
    }));

    return {
      frames,
      ffmpegAvailable: true,
      note: `Extracted ${frames.length} video frame(s) at ${interval}s interval.`,
    };
  } catch (err) {
    return {
      frames: [],
      ffmpegAvailable: false,
      note: `Frame extraction skipped or failed (${err instanceof Error ? err.message : "ffmpeg error"}).`,
    };
  }
}
