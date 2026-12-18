import { NextRequest } from "next/server";
import { apiCacheConfig, overpassConfig } from "@/src/config";
import { cached } from "@/src/lib/api-cache";
import { formatStationExit, pickNearestExit, type StationExit } from "@/src/utils/station-exit";

type OverpassNode = {
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
};

async function fetchStationExits(lat: number, lng: number): Promise<StationExit[]> {
  const query = `[out:json][timeout:10];(node["railway"="subway_entrance"](around:250,${lat},${lng});node["entrance"~"^(exit|main)$"](around:250,${lat},${lng}););out body 30;`;
  const body = `data=${encodeURIComponent(query)}`;
  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(overpassConfig.timeoutMs)]);

  let data: { elements?: OverpassNode[] } | null = null;
  try {
    data = await Promise.any(
      overpassConfig.mirrors.map(async (url) => {
        const res = await fetch(url, {
          method: "POST",
          body,
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": overpassConfig.userAgent,
          },
          signal,
        });
        if (!res.ok) throw new Error(`Overpass ${url}: ${res.status}`);
        return (await res.json()) as { elements?: OverpassNode[] };
      })
    );
  } catch {
    data = null;
  } finally {
    controller.abort();
  }

  if (!data) throw new Error("Overpass: all mirrors failed");

  const seen = new Set<string>();
  const exits: StationExit[] = [];
  for (const el of data.elements || []) {
    if (typeof el.lat !== "number" || typeof el.lon !== "number") continue;
    const label = formatStationExit(el.tags);
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    exits.push({
      id: `osm-${el.id}`,
      label,
      coords: { lat: el.lat, lng: el.lon },
    });
  }
  return exits;
}

export async function GET(request: NextRequest) {
  const lat = Number(request.nextUrl.searchParams.get("lat"));
  const lng = Number(request.nextUrl.searchParams.get("lng"));
  const toLatParam = request.nextUrl.searchParams.get("toLat");
  const toLngParam = request.nextUrl.searchParams.get("toLng");

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
    return Response.json({ error: "Valid lat and lng are required" }, { status: 400 });
  }

  const rLat = lat.toFixed(4);
  const rLng = lng.toFixed(4);

  const toLat = toLatParam != null ? Number(toLatParam) : NaN;
  const toLng = toLngParam != null ? Number(toLngParam) : NaN;
  const target = Number.isFinite(toLat) && Number.isFinite(toLng) ? { lat: toLat, lng: toLng } : null;

  try {
    const { data: exits, status } = await cached({
      provider: "overpass",
      key: `station-exits:${rLat}:${rLng}`,
      ...apiCacheConfig.policies.stations,
      fetcher: () => fetchStationExits(Number(rLat), Number(rLng)),
    });
    return Response.json(
      { exit: pickNearestExit(exits, target), exits },
      { headers: { "X-Cache": status, "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" } }
    );
  } catch {
    return Response.json({ exit: null, exits: [], degraded: true }, { status: 200 });
  }
}

