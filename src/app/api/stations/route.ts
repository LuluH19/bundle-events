import { NextRequest } from "next/server";
import type { StationData } from "@/src/types";
import { sncfConfig } from "@/src/config";
import { getSncfStationsCached, nearbyStations } from "@/src/lib/sncf-stations";
import { limitProviderRoute } from "@/src/lib/rate-limit";
import { FALLBACK_STATIONS } from "@/src/utils/constants/fallback-stations";

// GET /api/stations — returns all stations (cached)
// GET /api/stations?lat=X&lng=Y&radius=50 — returns stations near a point
//
// SNCF down with no cached copy: answers from the static list of main stations
// (`degraded: true`, `X-Data-Source: static`) so the train option stays on offer.
export async function GET(request: NextRequest) {
  const limited = limitProviderRoute(request, "stations");
  if (limited) return limited;

  let stations: StationData[] = FALLBACK_STATIONS;
  const headers: Record<string, string> = { "X-Data-Source": "static" };
  if (sncfConfig.apiKey) {
    try {
      const result = await getSncfStationsCached();
      if (result.data.length) {
        stations = result.data;
        headers["X-Data-Source"] = "sncf";
        headers["X-Cache"] = result.status;
      }
    } catch {
      console.warn("[stations] SNCF unavailable, serving the static main-station list");
    }
  }
  const degraded = headers["X-Data-Source"] === "static";

  const lat = request.nextUrl.searchParams.get("lat");
  const lng = request.nextUrl.searchParams.get("lng");
  const radius = request.nextUrl.searchParams.get("radius");

  if (lat && lng) {
    const nearby = nearbyStations(stations, { lat: parseFloat(lat), lng: parseFloat(lng) }, radius ? parseFloat(radius) : 50);
    return Response.json({ stations: nearby, total: stations.length, degraded }, { headers });
  }

  return Response.json({ total: stations.length, stations, degraded }, { headers });
}
