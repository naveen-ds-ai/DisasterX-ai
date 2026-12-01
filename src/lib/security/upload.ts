import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { AppError } from "@/lib/security/errors";

export type UploadContext = "media" | "support_attachment";

const MEDIA_ALLOWLIST = new Map<string, string[]>([
  ["image/jpeg", [".jpg", ".jpeg"]],
  ["image/png", [".png"]],
  ["image/webp", [".webp"]],
  ["image/tiff", [".tif", ".tiff"]],
  ["video/mp4", [".mp4"]],
  ["video/quicktime", [".mov"]],
  ["video/webm", [".webm"]],
]);

const SUPPORT_ALLOWLIST = new Map<string, string[]>([
  ["image/jpeg", [".jpg", ".jpeg"]],
  ["image/png", [".png"]],
  ["application/pdf", [".pdf"]],
  ["text/plain", [".txt", ".log"]],
  ["application/json", [".json"]],
]);

export const MAX_MEDIA_BYTES = 100 * 1024 * 1024; // 100 MB
export const MAX_SUPPORT_BYTES = 10 * 1024 * 1024; // 10 MB

export function sanitizeFilename(originalName: string): string {
  const base = path.basename(originalName || "upload.bin");
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/\.{2,}/g, ".");
  return cleaned.slice(0, 120) || "upload.bin";
}

export function detectMimeByMagicBytes(buf: Buffer, fallbackExt: string): string | null {
  if (buf.length < 4) {
    // Plain text / JSON heuristic (no null bytes, valid UTF-8 printable)
    if (fallbackExt === ".txt" || fallbackExt === ".log" || fallbackExt === ".json") {
      if (!buf.includes(0x00)) {
        return fallbackExt === ".json" ? "application/json" : "text/plain";
      }
    }
    return null;
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }
  // WEBP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  // TIFF (Little-endian II*\0 or Big-endian MM\0*)
  if (
    (buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) ||
    (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a)
  ) {
    return "image/tiff";
  }
  // PDF: %PDF-
  if (buf.subarray(0, 5).toString("ascii") === "%PDF-") {
    return "application/pdf";
  }
  // MP4 / MOV: ....ftyp
  if (buf.length >= 12 && buf.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buf.subarray(8, 12).toString("ascii");
    if (brand === "qt  ") return "video/quicktime";
    return "video/mp4";
  }
  // WebM: 1A 45 DF A3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return "video/webm";
  }

  // Text / JSON check (no null bytes)
  if ((fallbackExt === ".txt" || fallbackExt === ".log" || fallbackExt === ".json") && !buf.includes(0x00)) {
    const sample = buf.subarray(0, Math.min(buf.length, 4096)).toString("utf8");
    if (fallbackExt === ".json") {
      try {
        JSON.parse(buf.toString("utf8"));
        return "application/json";
      } catch {
        return null;
      }
    }
    if (!/[\x00-\x08\x0e-\x1f]/.test(sample)) {
      return "text/plain";
    }
  }

  return null;
}

export function validateAndSaveUpload(params: {
  buffer: Buffer;
  originalName: string;
  claimedMime?: string;
  context: UploadContext;
  subdir: string;
}): {
  safeName: string;
  storedPath: string;
  detectedMime: string;
  size: number;
} {
  const maxBytes = params.context === "media" ? MAX_MEDIA_BYTES : MAX_SUPPORT_BYTES;
  if (params.buffer.length === 0) {
    throw new AppError("Uploaded file is empty.", 400, "EMPTY_FILE");
  }
  if (params.buffer.length > maxBytes) {
    throw new AppError(
      `File exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`,
      413,
      "FILE_TOO_LARGE"
    );
  }

  const safeName = sanitizeFilename(params.originalName);
  const ext = path.extname(safeName).toLowerCase();
  const detectedMime = detectMimeByMagicBytes(params.buffer, ext);
  if (!detectedMime) {
    throw new AppError("Unsupported or unrecognized file signature.", 400, "INVALID_FILE_SIGNATURE");
  }

  const allowlist = params.context === "media" ? MEDIA_ALLOWLIST : SUPPORT_ALLOWLIST;
  const validExts = allowlist.get(detectedMime);
  if (!validExts || !validExts.includes(ext)) {
    throw new AppError(
      `File extension (${ext || "none"}) does not match detected content type (${detectedMime}).`,
      400,
      "MIME_EXTENSION_MISMATCH"
    );
  }

  const baseUploadDir = path.resolve(
    process.env.DISASTERX_UPLOAD_DIR || path.join(process.cwd(), "data", "uploads")
  );
  const targetDir = path.resolve(baseUploadDir, params.subdir.replace(/[^a-zA-Z0-9_-]/g, "_"));
  if (!targetDir.startsWith(baseUploadDir)) {
    throw new AppError("Invalid upload destination.", 400, "PATH_TRAVERSAL_BLOCKED");
  }

  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  const uniqueFilename = `${Date.now()}-${crypto.randomUUID()}${ext}`;
  const storedPath = path.resolve(targetDir, uniqueFilename);
  if (!storedPath.startsWith(targetDir)) {
    throw new AppError("Invalid target file path.", 400, "PATH_TRAVERSAL_BLOCKED");
  }

  fs.writeFileSync(storedPath, params.buffer);

  return {
    safeName,
    storedPath,
    detectedMime,
    size: params.buffer.length,
  };
}
