import type { RouteSegment } from "@/src/types";

type Place = RouteSegment["from"];

/** Longer than the server's SNCF timeout, so a slow answer still reaches the traveller. */
export const LOCAL_TRANSIT_CLIENT_TIMEOUT_MS = 3000;

export async function fetchLocalTransit(from: Place, to: Place): Promise<RouteSegment[]> {
  const params = new URLSearchParams({
    fromLat: from.coords.lat.toFixed(4), fromLng: from.coords.lng.toFixed(4),
    toLat: to.coords.lat.toFixed(4), toLng: to.coords.lng.toFixed(4),
  });
  try {
    const response = await fetch(`/api/transit?${params}`, { signal: AbortSignal.timeout(LOCAL_TRANSIT_CLIENT_TIMEOUT_MS) });
    if (!response.ok) return [];
    const { segments }: { segments: RouteSegment[] } = await response.json();
    if (!segments?.some(s => s.localMode)) return [];
    // The shared response deliberately omits the traveller's endpoint labels.
    segments[0].from = { name: from.name, coords: from.coords };
    segments[segments.length - 1].to = { name: to.name, coords: to.coords };
    return segments;
  } catch {
    return [];
  }
}

export async function fetchStationExit(params: URLSearchParams, signal: AbortSignal): Promise<string | null> {
  const response = await fetch(`/api/stations/exit?${params}`, { signal });
  if (!response.ok) return null;
  const data = await response.json();
  return data?.exit?.label ?? null;
}
