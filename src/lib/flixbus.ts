import "server-only";

import { apiCacheConfig, pricesConfig } from "@/src/config";
import { cached } from "@/src/lib/api-cache";
import { haversineDistance } from "@/src/utils/algorithms/geodesic";
import { placeKey } from "@/src/utils/price-leg";

export const FLIXBUS_HEADERS = { "User-Agent": "Mozilla/5.0", Accept: "application/json" };

/** FlixBus wants ride dates as DD.MM.YYYY. */
export function toFlixDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}.${m}.${y}`;
}

async function fetchFlixbusCityId(name: string, lat: number, lng: number): Promise<{ id: string | null }> {
  const url = `https://global.api.flixbus.com/search/autocomplete/cities?q=${encodeURIComponent(
    name
  )}&lang=fr&country=FR`;
  const res = await fetch(url, { headers: FLIXBUS_HEADERS, signal: AbortSignal.timeout(pricesConfig.timeoutMs) });
  if (!res.ok) throw new Error(`FlixBus autocomplete: HTTP ${res.status}`);

  const data = (await res.json()) as {
    id: string;
    location?: { lat: number; lon: number };
  }[];
  if (!Array.isArray(data) || !data.length) return { id: null };

  const best = data
    .filter(c => c.id && c.location)
    .map(c => ({ id: c.id, d: haversineDistance({ lat, lng }, { lat: c.location!.lat, lng: c.location!.lon }) }))
    .sort((a, b) => a.d - b.d)[0];

  return { id: best?.id ?? null };
}

/**
 * Resolve a city name to a FlixBus city UUID, closest to the leg coordinates.
 * FlixBus' shop deep-link and search API need these internal UUIDs (a plain city
 * name won't do), so we resolve them via their public autocomplete server-side.
 * Shared cache (issue #153): `null` ("no such city") is cached too. Throws when
 * FlixBus cannot be reached and no cached copy exists.
 */
export async function lookupFlixbusCityId(name: string, lat: number, lng: number): Promise<string | null> {
  const { data } = await cached({
    provider: "flixbus",
    key: `city:${placeKey(name, lat, lng)}`,
    ...apiCacheConfig.policies.placeIds,
    fetcher: () => fetchFlixbusCityId(name, lat, lng),
  });
  return data.id;
}

/** Same as `lookupFlixbusCityId`, but an unavailable provider also gives `null` (booking links fall back to Google Maps). */
export function resolveFlixbusCityId(name: string, lat: number, lng: number): Promise<string | null> {
  return lookupFlixbusCityId(name, lat, lng).catch(() => null);
}
