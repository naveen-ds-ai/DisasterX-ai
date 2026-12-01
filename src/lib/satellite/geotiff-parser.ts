import { fromArrayBuffer } from "geotiff";

export interface GeoTiffMetadata {
  isGeoTiff: boolean;
  width: number;
  height: number;
  samplesPerPixel: number;
  origin: [number, number] | null;
  resolution: [number, number] | null;
  bbox: [number, number, number, number] | null; // [minX, minY, maxX, maxY]
  epsgCode: number | null;
  isGeographicWgs84: boolean;
  meanIntensity: number | null;
  notes: string;
}

export async function parseGeoTiffBuffer(buffer: Buffer): Promise<GeoTiffMetadata> {
  try {
    const ab = Uint8Array.from(buffer).buffer;
    const tiff = await fromArrayBuffer(ab);
    const image = await tiff.getImage();
    const width = image.getWidth();
    const height = image.getHeight();
    const samplesPerPixel = image.getSamplesPerPixel();
    const geoKeys = image.getGeoKeys() as Record<string, unknown> | undefined;
    const epsgCode =
      typeof geoKeys?.GeographicTypeGeoKey === "number"
        ? geoKeys.GeographicTypeGeoKey
        : typeof geoKeys?.ProjectedCSTypeGeoKey === "number"
        ? geoKeys.ProjectedCSTypeGeoKey
        : null;

    let origin: [number, number] | null = null;
    let resolution: [number, number] | null = null;
    let bbox: [number, number, number, number] | null = null;

    try {
      const o = image.getOrigin();
      const r = image.getResolution();
      const b = image.getBoundingBox();
      if (o && o.length >= 2 && Number.isFinite(o[0]) && Number.isFinite(o[1])) {
        origin = [o[0], o[1]];
      }
      if (r && r.length >= 2 && Number.isFinite(r[0]) && Number.isFinite(r[1])) {
        resolution = [r[0], r[1]];
      }
      if (b && b.length === 4 && b.every((v) => Number.isFinite(v))) {
        bbox = [b[0], b[1], b[2], b[3]];
      }
    } catch {
      // File may be a plain TIFF without GeoTIFF tiepoint/scale tags
    }

    // Downsampled preview intensity statistics (max 64x64)
    let meanIntensity: number | null = null;
    try {
      const targetW = Math.min(width, 64);
      const targetH = Math.min(height, 64);
      const rasters = await image.readRasters({ width: targetW, height: targetH });
      const band0 = rasters[0] as ArrayLike<number> | undefined;
      if (band0 && band0.length > 0) {
        let sum = 0;
        for (let i = 0; i < band0.length; i++) {
          sum += Number(band0[i]) || 0;
        }
        meanIntensity = Number((sum / band0.length).toFixed(2));
      }
    } catch {
      // ignore raster read errors
    }

    const isGeographicWgs84 =
      bbox !== null &&
      Math.abs(bbox[0]) <= 180 &&
      Math.abs(bbox[2]) <= 180 &&
      Math.abs(bbox[1]) <= 90 &&
      Math.abs(bbox[3]) <= 90;

    return {
      isGeoTiff: Boolean(origin && resolution && bbox),
      width,
      height,
      samplesPerPixel,
      origin,
      resolution,
      bbox,
      epsgCode,
      isGeographicWgs84,
      meanIntensity,
      notes:
        origin && bbox
          ? "GeoTIFF spatial transform and bounding box extracted."
          : "Standard TIFF detected without GeoTIFF georeferencing tags.",
    };
  } catch (err) {
    return {
      isGeoTiff: false,
      width: 0,
      height: 0,
      samplesPerPixel: 0,
      origin: null,
      resolution: null,
      bbox: null,
      epsgCode: null,
      isGeographicWgs84: false,
      meanIntensity: null,
      notes: `Not a valid GeoTIFF (${err instanceof Error ? err.message : "parse error"}).`,
    };
  }
}

export function computeTemporalChangeSummary(params: {
  beforeMeanIntensity: number | null;
  afterMeanIntensity: number | null;
  cloudCoverPercent?: number;
}): {
  deltaIntensity: number | null;
  floodChangeIndicator: string;
  cloudHandlingNote: string;
} {
  const cloud = params.cloudCoverPercent ?? 0;
  const cloudHandlingNote =
    cloud > 30
      ? `Elevated cloud cover (${cloud}%): optical comparison reliability reduced; prefer Sentinel-1 SAR backscatter.`
      : `Acceptable cloud cover (${cloud}%): optical & SAR fusion eligible.`;

  if (params.beforeMeanIntensity === null || params.afterMeanIntensity === null) {
    return {
      deltaIntensity: null,
      floodChangeIndicator: "Insufficient raster intensity metadata for quantitative diff.",
      cloudHandlingNote,
    };
  }

  const delta = Number((params.afterMeanIntensity - params.beforeMeanIntensity).toFixed(2));
  const absDelta = Math.abs(delta);
  const indicator =
    absDelta > 25
      ? "Significant surface reflectance/backscatter change detected (potential inundation or structural debris)."
      : absDelta > 8
      ? "Moderate temporal change observed between pre-event and post-event passes."
      : "Minimal radiometric change between compared rasters.";

  return {
    deltaIntensity: delta,
    floodChangeIndicator: indicator,
    cloudHandlingNote,
  };
}
