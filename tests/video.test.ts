import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolveFfmpegPath } from "@/lib/cv/video";

const previousFfmpegPath = process.env.FFMPEG_PATH;
let tempDir: string | null = null;

afterEach(() => {
  if (previousFfmpegPath === undefined) delete process.env.FFMPEG_PATH;
  else process.env.FFMPEG_PATH = previousFfmpegPath;
  if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  tempDir = null;
});

describe("FFmpeg path resolution", () => {
  it("uses a configured path only when the file exists", () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "dx-ffmpeg-test-"));
    const configuredPath = path.join(tempDir, "ffmpeg");
    fs.writeFileSync(configuredPath, "");

    process.env.FFMPEG_PATH = configuredPath;
    expect(resolveFfmpegPath()).toBe(configuredPath);

    process.env.FFMPEG_PATH = path.join(tempDir, "missing-ffmpeg");
    expect(resolveFfmpegPath()).toBe("ffmpeg");
  });

  it("falls back to the host PATH when no override is configured", () => {
    delete process.env.FFMPEG_PATH;

    expect(resolveFfmpegPath()).toBe("ffmpeg");
  });
});
