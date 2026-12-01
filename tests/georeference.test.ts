import { describe, expect, it } from "vitest";
import { RawDetection } from "@/lib/cv/detector";
import { georeferenceDetections } from "@/lib/geo/georeference";
import { detectionsToCsv, detectionsToGeoJson } from "@/lib/geo/export";

const sampleDetections: RawDetection[] = [
  {
    frameIndex: 0,
    timestampSec: 0,
    objectClass: "Flooded regions",
    confidence: 0.91,
    bbox: { x: 0.2, y: 0.2, width: 0.2, height: 0.2 },
    severity: "critical",
  },
];

describe("Georeferencing & Export Integrity", () => {
  it("never fabricates GPS coordinates when metadata is absent", () => {
    const res = georeferenceDetections(sampleDetections, { uav: null, geoTiff: null });
    expect(res.summary.georeferencedCount).toBe(0);
    expect(res.summary.accuracyStatus).toBe("uncalibrated_no_gps");
    expect(res.records[0].lat).toBeNull();
    expect(res.records[0].lon).toBeNull();
    expect(res.records[0].accuracyMeters).toBeNull();

    const geojson = detectionsToGeoJson(res.records);
    expect(geojson.features).toHaveLength(0);
    expect(geojson.metadata.omittedWithoutCoordinates).toBe(1);
  });

  it("projects coordinates accurately from GeoTIFF bounds without inventing RMSE", () => {
    const res = georeferenceDetections(sampleDetections, {
      geoTiff: {
        isGeoTiff: true,
        width: 1000,
        height: 1000,
        samplesPerPixel: 3,
        origin: [80.0, 13.5],
        resolution: [0.001, -0.001],
        bbox: [80.0, 12.5, 81.0, 13.5],
        epsgCode: 4326,
        isGeographicWgs84: true,
        meanIntensity: 112,
        notes: "Valid",
      },
    });
    expect(res.summary.accuracyStatus).toBe("calibrated_geotiff");
    expect(res.records[0].lon).toBeCloseTo(80.3, 3);
    expect(res.records[0].lat).toBeCloseTo(13.2, 3);
    expect(res.records[0].accuracyMeters).toBeNull();
  });

  it("projects coordinates from UAV GPS + attitude and prevents CSV formula injection", () => {
    const res = georeferenceDetections(sampleDetections, {
      uav: {
        hasGps: true,
        latitude: 13.08,
        longitude: 80.27,
        altitudeMeters: 120,
        yawDeg: 0,
        pitchDeg: -90,
        rollDeg: 0,
        focalLengthMm: 24,
        sensorWidthMm: 36,
        imageWidth: 4000,
        imageHeight: 3000,
        capturedAt: "2026-12-01T00:00:00Z",
        cameraMake: "DJI",
        cameraModel: "Mavic",
        sourceNotes: "EXIF GPS",
      },
    });
    expect(res.summary.accuracyStatus).toBe("uav_gps_attitude_estimated");
    expect(res.records[0].lat).not.toBeNull();
    expect(res.records[0].lon).not.toBeNull();

    const csv = detectionsToCsv([
      {
        ...res.records[0],
        id: "=CMD('calc')",
      },
    ]);
    expect(csv).toContain("'=CMD('calc')");
  });
});
