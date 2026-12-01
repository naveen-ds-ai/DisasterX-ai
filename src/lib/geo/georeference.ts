import { RawDetection } from "@/lib/cv/detector";
import { GeoTiffMetadata } from "@/lib/satellite/geotiff-parser";
import { UavCameraMetadata } from "@/lib/uav/metadata";

export type AccuracyStatus =
  | "calibrated_geotiff"
  | "uav_gps_attitude_estimated"
  | "uav_gps_uncalibrated"
  | "uncalibrated_no_gps";

export interface GeoreferencedDetection extends RawDetection {
  lat: number | null;
  lon: number | null;
  altitudeMeters: number | null;
  accuracyStatus: AccuracyStatus;
  accuracyMeters: number | null;
  georefNote: string;
}

export interface GeorefInputContext {
  uav?: UavCameraMetadata | null;
  geoTiff?: GeoTiffMetadata | null;
  /** Optional explicit ground-control validation error in meters, if measured */
  validatedGcpRmseMeters?: number | null;
}

/**
 * Projects image bounding boxes to geographical coordinates ONLY when valid
 * geospatial metadata exists. Never invents GPS coordinates or claims a fixed
 * positional accuracy without calibration/validation data.
 */
export function georeferenceDetections(
  detections: RawDetection[],
  ctx: GeorefInputContext
): {
  records: GeoreferencedDetection[];
  summary: {
    georeferencedCount: number;
    uncalibratedCount: number;
    accuracyStatus: AccuracyStatus;
    notes: string;
  };
} {
  const geo = ctx.geoTiff;
  const uav = ctx.uav;

  // Case 1: GeoTIFF with valid WGS84 bounding box & affine parameters
  if (geo && geo.isGeoTiff && geo.bbox && geo.isGeographicWgs84) {
    const [minLon, minLat, maxLon, maxLat] = geo.bbox;
    const gcpRmse =
      typeof ctx.validatedGcpRmseMeters === "number" && ctx.validatedGcpRmseMeters > 0
        ? ctx.validatedGcpRmseMeters
        : null;

    const records: GeoreferencedDetection[] = detections.map((d) => {
      const cx = d.bbox.x + d.bbox.width / 2;
      const cy = d.bbox.y + d.bbox.height / 2;
      const lon = Number((minLon + cx * (maxLon - minLon)).toFixed(6));
      const lat = Number((maxLat - cy * (maxLat - minLat)).toFixed(6));

      return {
        ...d,
        lat,
        lon,
        altitudeMeters: null,
        accuracyStatus: "calibrated_geotiff",
        accuracyMeters: gcpRmse,
        georefNote: gcpRmse
          ? `Projected via GeoTIFF affine bounds; validated GCP RMSE ${gcpRmse}m.`
          : "Projected via GeoTIFF affine bounds; positional RMSE unvalidated (no external GCPs supplied).",
      };
    });

    return {
      records,
      summary: {
        georeferencedCount: records.length,
        uncalibratedCount: 0,
        accuracyStatus: "calibrated_geotiff",
        notes: "Georeferenced using GeoTIFF WGS84 tiepoints/bounds.",
      },
    };
  }

  // Case 2: UAV image with GPS coordinates
  if (uav && uav.hasGps && uav.latitude !== null && uav.longitude !== null) {
    const hasAttitudeAndIntrinsics =
      uav.altitudeMeters !== null &&
      uav.altitudeMeters > 0 &&
      uav.focalLengthMm !== null &&
      uav.yawDeg !== null;

    const accuracyStatus: AccuracyStatus = hasAttitudeAndIntrinsics
      ? "uav_gps_attitude_estimated"
      : "uav_gps_uncalibrated";

    // Ground footprint approximation only when altitude & focal length exist;
    // assume standard 24mm-equiv if sensor width missing and mark as uncalibrated estimate.
    const sensorWidthMm = uav.sensorWidthMm ?? 6.3;
    const alt = uav.altitudeMeters ?? 0;
    const focal = uav.focalLengthMm ?? 0;
    const yawRad = ((uav.yawDeg ?? 0) * Math.PI) / 180;

    const records: GeoreferencedDetection[] = detections.map((d) => {
      if (!hasAttitudeAndIntrinsics) {
        return {
          ...d,
          lat: uav.latitude,
          lon: uav.longitude,
          altitudeMeters: uav.altitudeMeters,
          accuracyStatus: "uav_gps_uncalibrated",
          accuracyMeters: null,
          georefNote:
            "Tagged with UAV camera GPS center only; missing camera attitude/intrinsics for per-pixel ground projection (accuracy unknown).",
        };
      }

      const swathMeters = (alt * sensorWidthMm) / focal;
      const dxNorm = d.bbox.x + d.bbox.width / 2 - 0.5;
      const dyNorm = 0.5 - (d.bbox.y + d.bbox.height / 2);
      const localEast = dxNorm * swathMeters;
      const localNorth = dyNorm * swathMeters;

      const rotEast = localEast * Math.cos(yawRad) - localNorth * Math.sin(yawRad);
      const rotNorth = localEast * Math.sin(yawRad) + localNorth * Math.cos(yawRad);

      const metersPerDegLat = 111320;
      const metersPerDegLon = 111320 * Math.cos((uav.latitude! * Math.PI) / 180);

      const lat = Number((uav.latitude! + rotNorth / metersPerDegLat).toFixed(6));
      const lon = Number((uav.longitude! + rotEast / Math.max(metersPerDegLon, 1e-6)).toFixed(6));

      return {
        ...d,
        lat,
        lon,
        altitudeMeters: uav.altitudeMeters,
        accuracyStatus: "uav_gps_attitude_estimated",
        accuracyMeters: null,
        georefNote:
          "Projected using UAV EXIF GPS + altitude + yaw + focal length (approximate; uncalibrated against ground control points).",
      };
    });

    return {
      records,
      summary: {
        georeferencedCount: records.length,
        uncalibratedCount: 0,
        accuracyStatus,
        notes: hasAttitudeAndIntrinsics
          ? "Projected from UAV GPS + altitude + yaw + focal length (accuracy unvalidated without GCPs)."
          : "Tagged with UAV GPS center only (missing attitude/intrinsics; accuracy unknown).",
      },
    };
  }

  // Case 3: No valid geospatial metadata — NEVER fabricate coordinates!
  const records: GeoreferencedDetection[] = detections.map((d) => ({
    ...d,
    lat: null,
    lon: null,
    altitudeMeters: null,
    accuracyStatus: "uncalibrated_no_gps",
    accuracyMeters: null,
    georefNote:
      "Uncalibrated / unknown location: source media contains no valid GPS or GeoTIFF spatial transform.",
  }));

  return {
    records,
    summary: {
      georeferencedCount: 0,
      uncalibratedCount: records.length,
      accuracyStatus: "uncalibrated_no_gps",
      notes: "No GPS or GeoTIFF transform available; coordinates remain null (not fabricated).",
    },
  };
}
