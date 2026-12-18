import type { LatLng } from "@/src/types";

const EARTH_RADIUS_KM = 6371;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function haversineDistance(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const aLat = toRad(a.lat);
  const bLat = toRad(b.lat);

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(aLat) * Math.cos(bLat) * Math.sin(dLng / 2) ** 2;

  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(Math.max(0, h))));
}

export function interpolateGreatCircle(
  from: LatLng,
  to: LatLng,
  numPoints: number = 100
): [number, number][] {
  const lat1 = toRad(from.lat);
  const lng1 = toRad(from.lng);
  const lat2 = toRad(to.lat);
  const lng2 = toRad(to.lng);

  const h =
    Math.sin((lat2 - lat1) / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin((lng2 - lng1) / 2) ** 2;
  const d = 2 * Math.asin(Math.min(1, Math.sqrt(Math.max(0, h))));

  const sinD = Math.sin(d);
  if (d < 1e-10 || sinD < 1e-10 || numPoints < 1) {
    return [[from.lat, from.lng]];
  }

  const invSinD = 1 / sinD;
  const cosLat1 = Math.cos(lat1);
  const cosLat2 = Math.cos(lat2);
  const x1 = cosLat1 * Math.cos(lng1);
  const y1 = cosLat1 * Math.sin(lng1);
  const z1 = Math.sin(lat1);
  const x2 = cosLat2 * Math.cos(lng2);
  const y2 = cosLat2 * Math.sin(lng2);
  const z2 = Math.sin(lat2);

  const points: [number, number][] = [];

  for (let i = 0; i <= numPoints; i++) {
    const f = i / numPoints;
    const a = Math.sin((1 - f) * d) * invSinD;
    const b = Math.sin(f * d) * invSinD;

    const x = a * x1 + b * x2;
    const y = a * y1 + b * y2;
    const z = a * z1 + b * z2;

    const lat = toDeg(Math.atan2(z, Math.sqrt(x * x + y * y)));
    const lng = toDeg(Math.atan2(y, x));

    points.push([lat, lng]);
  }

  return points;
}

export function estimateFlightDuration(distanceKm: number): number {
  const cruiseSpeedKmh = 800;
  const overheadMinutes = 60; // boarding, taxiing, etc.
  return (distanceKm / cruiseSpeedKmh) * 60 + overheadMinutes;
}
