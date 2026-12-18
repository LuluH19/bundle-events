import { NextRequest } from "next/server";
import { sncfConfig } from "@/src/config";
import { getSncfStationsCached } from "@/src/lib/sncf-stations";
import { haversineDistance } from "@/src/utils/algorithms/geodesic";

function parseCoord(raw: string | null, max: number): number | null {
  if (!raw || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && Math.abs(n) <= max ? n : null;
}

// GET /api/stations — returns all stations (cached)
// GET /api/stations?lat=X&lng=Y&radius=50 — returns stations near a point
export async function GET(request: NextRequest) {
  if (!sncfConfig.apiKey) {
    return Response.json({ error: "SNCF_API_KEY not configured" }, { status: 500 });
  }

  const latParam = request.nextUrl.searchParams.get("lat");
  const lngParam = request.nextUrl.searchParams.get("lng");
  const radiusParam = request.nextUrl.searchParams.get("radius");

  let filterPoint: { lat: number; lng: number } | null = null;
  let radiusKm = 50;

  if (latParam !== null || lngParam !== null) {
    const lat = parseCoord(latParam, 90);
    const lng = parseCoord(lngParam, 180);
    if (lat === null || lng === null) {
      return Response.json({ error: "Valid lat and lng required" }, { status: 400 });
    }
    filterPoint = { lat, lng };
  }

  if (radiusParam !== null) {
    const parsedRadius = radiusParam.trim() === "" ? NaN : Number(radiusParam);
    if (!Number.isFinite(parsedRadius) || parsedRadius <= 0 || parsedRadius > 2000) {
      return Response.json({ error: "Valid radius (0 < radius <= 2000) required" }, { status: 400 });
    }
    radiusKm = parsedRadius;
  }

  let stations;
  let cacheStatus: string;
  try {
    const result = await getSncfStationsCached();
    stations = result.data;
    cacheStatus = result.status;
  } catch {
    return Response.json({ error: "Stations unavailable", stations: [], total: 0 }, { status: 503 });
  }
  const headers = {
    "X-Cache": cacheStatus,
    "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
  };

  if (filterPoint) {
    const nearby = stations
      .map((s) => ({ ...s, dist: haversineDistance(filterPoint, s.coords) }))
      .filter((s) => s.dist <= radiusKm)
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 20);
    return Response.json({ stations: nearby, total: stations.length }, { headers });
  }

  return Response.json({ total: stations.length, stations }, { headers });
}
