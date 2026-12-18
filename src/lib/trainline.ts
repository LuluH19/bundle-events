import { haversineDistance } from "@/src/utils/algorithms/geodesic";
import { pricesConfig } from "@/src/config/prices";
import { memoize } from "@/src/lib/memo-cache";

export const TRAINLINE_HEADERS = {
  "User-Agent": "Mozilla/5.0",
  Accept: "application/json",
};

const URN_TTL_MS = 24 * 60 * 60 * 1000;
const NOT_FOUND = Symbol("trainline-urn-not-found");

/**
 * Resolve a station/city name to a Trainline location URN, picking the candidate
 * closest to the coordinates we already have for the leg. Trainline's booking
 * deep-link (/book/results) and journey search need these proprietary URNs — they
 * aren't derivable from a plain station name, so we look them up server-side.
 */
export async function resolveTrainlineUrn(name: string, lat: number, lng: number): Promise<string | null> {
  const key = `trainline:urn:${name.trim().toLowerCase()}:${lat.toFixed(2)},${lng.toFixed(2)}`;
  try {
    return await memoize(key, URN_TTL_MS, async () => {
      const url = `https://www.thetrainline.com/api/locations-search/v2/search?searchTerm=${encodeURIComponent(
        name
      )}&locale=fr-FR`;
      const res = await fetch(url, {
        headers: TRAINLINE_HEADERS,
        signal: AbortSignal.timeout(pricesConfig.timeoutMs),
      });
      if (!res.ok) throw new Error(`Trainline location search HTTP ${res.status}`);

      const data = (await res.json()) as {
        searchLocations?: { code: string; latitude: number; longitude: number; locationType?: string }[];
      };
      const locs = (data.searchLocations || []).filter(l => l.code?.startsWith("urn:trainline:generic:loc:"));
      if (!locs.length) throw NOT_FOUND;

      const best = locs
        .map(l => ({ code: l.code, d: haversineDistance({ lat, lng }, { lat: l.latitude, lng: l.longitude }) }))
        .sort((a, b) => a.d - b.d)[0];

      if (!best?.code) throw NOT_FOUND;
      return best.code;
    });
  } catch {
    return null;
  }
}
