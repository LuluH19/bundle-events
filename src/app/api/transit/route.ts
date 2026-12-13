import type { NextRequest } from "next/server";
import { fastestLocalJourney } from "@/src/adapters/sncf-transit.adapter";
import { apiCacheConfig, sncfConfig } from "@/src/config";
import { cached } from "@/src/lib/api-cache";
import type { LatLng } from "@/src/types";
import { haversineDistance } from "@/src/utils/algorithms/geodesic";
import { geometrySearchDatetime } from "@/src/utils/algorithms/representative-journey";

function point(params: URLSearchParams, prefix: "from" | "to"): LatLng | null {
  const rawLat = params.get(prefix + "Lat");
  const rawLng = params.get(prefix + "Lng");
  if (!rawLat?.trim() || !rawLng?.trim()) return null;
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (!(lat >= 41.2 && lat <= 51.2 && lng >= -5.4 && lng <= 9.8)) return null;
  return { lat: +lat.toFixed(4), lng: +lng.toFixed(4) };
}

async function fetchTransit(from: string, to: string) {
  const params = new URLSearchParams({
    from, to, count: "3", disable_geojson: "false",
    datetime: geometrySearchDatetime(new Date()),
  });
  const response = await fetch(`${sncfConfig.baseUrl}/coverage/sncf/journeys?${params}`, {
    headers: { Authorization: `Basic ${btoa(sncfConfig.apiKey + ":")}` },
    signal: AbortSignal.timeout(sncfConfig.timeoutMs),
  });
  // A local network may have no route. This must not trip the shared SNCF circuit breaker.
  if (response.status === 404) {
    const id = (await response.json()).error?.id;
    if (["no_solution", "no_origin", "no_destination", "no_origin_nor_destination"].includes(id)) return [];
  }
  if (!response.ok) throw new Error("SNCF transit unavailable");
  const data = await response.json();
  if (!Array.isArray(data.journeys)) throw new Error("Invalid SNCF response");
  return fastestLocalJourney(data.journeys);
}

export async function GET(request: NextRequest) {
  const from = point(request.nextUrl.searchParams, "from");
  const to = point(request.nextUrl.searchParams, "to");
  if (!from || !to || haversineDistance(from, to) > 60) {
    return Response.json({ error: "Invalid local journey" }, { status: 400 });
  }

  if (sncfConfig.apiKey) {
    const origin = `${from.lng};${from.lat}`;
    const destination = `${to.lng};${to.lat}`;
    try {
      const { data: segments, status } = await cached({
        provider: "sncf",
        key: `transit:v1:${origin}:${destination}`,
        ...apiCacheConfig.policies.localTransit,
        fetcher: () => fetchTransit(origin, destination),
      });
      return Response.json({ segments }, { headers: { "X-Cache": status } });
    } catch {
      // The client keeps its walking and road alternatives.
    }
  }
  return Response.json({ segments: [], degraded: true }, { status: 503 });
}
