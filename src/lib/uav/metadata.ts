import exifr from "exifr";

export interface UavCameraMetadata {
  hasGps: boolean;
  latitude: number | null;
  longitude: number | null;
  altitudeMeters: number | null;
  yawDeg: number | null;
  pitchDeg: number | null;
  rollDeg: number | null;
  focalLengthMm: number | null;
  sensorWidthMm: number | null;
  imageWidth: number | null;
  imageHeight: number | null;
  capturedAt: string | null;
  cameraMake: string | null;
  cameraModel: string | null;
  sourceNotes: string;
}

function asFiniteNumber(val: unknown): number | null {
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

export async function extractUavMetadata(buffer: Buffer): Promise<UavCameraMetadata> {
  try {
    const parsed = (await exifr.parse(buffer, {
      gps: true,
      xmp: true,
      tiff: true,
      exif: true,
    })) as Record<string, unknown> | undefined;

    if (!parsed) {
      return {
        hasGps: false,
        latitude: null,
        longitude: null,
        altitudeMeters: null,
        yawDeg: null,
        pitchDeg: null,
        rollDeg: null,
        focalLengthMm: null,
        sensorWidthMm: null,
        imageWidth: null,
        imageHeight: null,
        capturedAt: null,
        cameraMake: null,
        cameraModel: null,
        sourceNotes: "No EXIF/XMP metadata found in uploaded media.",
      };
    }

    const lat = asFiniteNumber(parsed.latitude);
    const lon = asFiniteNumber(parsed.longitude);
    const alt =
      asFiniteNumber(parsed.GPSAltitude) ??
      asFiniteNumber(parsed.RelativeAltitude) ??
      asFiniteNumber(parsed.AbsoluteAltitude);

    const yawDeg =
      asFiniteNumber(parsed.GimbalYawDegree) ??
      asFiniteNumber(parsed.FlightYawDegree) ??
      asFiniteNumber(parsed.GPSImgDirection);
    const pitchDeg =
      asFiniteNumber(parsed.GimbalPitchDegree) ?? asFiniteNumber(parsed.FlightPitchDegree);
    const rollDeg =
      asFiniteNumber(parsed.GimbalRollDegree) ?? asFiniteNumber(parsed.FlightRollDegree);

    const focalLengthMm = asFiniteNumber(parsed.FocalLength);
    const imageWidth =
      asFiniteNumber(parsed.ExifImageWidth) ?? asFiniteNumber(parsed.ImageWidth);
    const imageHeight =
      asFiniteNumber(parsed.ExifImageHeight) ?? asFiniteNumber(parsed.ImageHeight);

    const rawDate = parsed.DateTimeOriginal ?? parsed.CreateDate ?? parsed.ModifyDate;
    const capturedAt =
      rawDate instanceof Date
        ? rawDate.toISOString()
        : typeof rawDate === "string"
        ? rawDate
        : null;

    const hasGps = lat !== null && lon !== null;

    return {
      hasGps,
      latitude: lat,
      longitude: lon,
      altitudeMeters: alt,
      yawDeg,
      pitchDeg,
      rollDeg,
      focalLengthMm,
      sensorWidthMm: null,
      imageWidth,
      imageHeight,
      capturedAt,
      cameraMake: typeof parsed.Make === "string" ? parsed.Make : null,
      cameraModel: typeof parsed.Model === "string" ? parsed.Model : null,
      sourceNotes: hasGps
        ? "GPS coordinates extracted from real EXIF/XMP metadata."
        : "EXIF/XMP parsed, but no GPS coordinates were embedded in this file.",
    };
  } catch {
    return {
      hasGps: false,
      latitude: null,
      longitude: null,
      altitudeMeters: null,
      yawDeg: null,
      pitchDeg: null,
      rollDeg: null,
      focalLengthMm: null,
      sensorWidthMm: null,
      imageWidth: null,
      imageHeight: null,
      capturedAt: null,
      cameraMake: null,
      cameraModel: null,
      sourceNotes: "Metadata parser could not read EXIF/XMP headers for this file format.",
    };
  }
}
