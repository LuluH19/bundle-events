import "server-only";

import { apiCacheConfig, pricesConfig } from "@/src/config";
import { cached } from "@/src/lib/api-cache";
import { haversineDistance } from "@/src/utils/algorithms/geodesic";
import { placeKey } from "@/src/utils/price-leg";

export const TRAINLINE_HEADERS = {
  "User-Agent": "Mozilla/5.0",
  Accept: "application/json",
};

async function fetchTrainlineUrn(name: string, lat: number, lng: number): Promise<{ urn: string | null }> {
  const url = `https://www.thetrainline.com/api/locations-search/v2/search?searchTerm=${encodeURIComponent(
    name
  )}&locale=fr-FR`;
  const res = await fetch(url, { headers: TRAINLINE_HEADERS, signal: AbortSignal.timeout(pricesConfig.timeoutMs) });
  if (!res.ok) throw new Error(`Trainline locations: HTTP ${res.status}`);

  const data = (await res.json()) as {
    searchLocations?: { code: string; latitude: number; longitude: number; locationType?: string }[];
  };
  const locs = (data.searchLocations || []).filter(l => l.code?.startsWith("urn:trainline:generic:loc:"));
  if (!locs.length) return { urn: null };

  const best = locs
    .map(l => ({ code: l.code, d: haversineDistance({ lat, lng }, { lat: l.latitude, lng: l.longitude }) }))
    .sort((a, b) => a.d - b.d)[0];

  return { urn: best?.code ?? null };
}

/**
 * Resolve a station/city name to a Trainline location URN, picking the candidate
 * closest to the coordinates we already have for the leg. Trainline's booking
 * deep-link (/book/results) and journey search need these proprietary URNs — they
 * aren't derivable from a plain station name, so we look them up server-side.
 * Shared cache (issue #153): `null` ("no such place") is cached too. Throws when
 * Trainline cannot be reached and no cached copy exists.
 */
export async function lookupTrainlineUrn(name: string, lat: number, lng: number): Promise<string | null> {
  const { data } = await cached({
    provider: "trainline",
    key: `location:${placeKey(name, lat, lng)}`,
    ...apiCacheConfig.policies.placeIds,
    fetcher: () => fetchTrainlineUrn(name, lat, lng),
  });
  return data.urn;
}

/** Same as `lookupTrainlineUrn`, but an unavailable provider also gives `null` (booking links fall back to Google Maps). */
export function resolveTrainlineUrn(name: string, lat: number, lng: number): Promise<string | null> {
  return lookupTrainlineUrn(name, lat, lng).catch(() => null);
}
