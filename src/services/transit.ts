import type { RouteSegment } from "@/src/types";

type Place = RouteSegment["from"];

export async function fetchLocalTransit(from: Place, to: Place): Promise<RouteSegment[]> {
  const params = new URLSearchParams({
    fromLat: String(from.coords.lat), fromLng: String(from.coords.lng),
    toLat: String(to.coords.lat), toLng: String(to.coords.lng),
  });
  try {
    const response = await fetch(`/api/transit?${params}`, { signal: AbortSignal.timeout(7000) });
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
