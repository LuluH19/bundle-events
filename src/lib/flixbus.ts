import { haversineDistance } from "@/src/utils/algorithms/geodesic";
import { pricesConfig } from "@/src/config/prices";
import { memoize } from "@/src/lib/memo-cache";

export const FLIXBUS_HEADERS = { "User-Agent": "Mozilla/5.0", Accept: "application/json" };

const CITY_ID_TTL_MS = 24 * 60 * 60 * 1000;
const NOT_FOUND = Symbol("flixbus-city-not-found");

/** FlixBus wants ride dates as DD.MM.YYYY. */
export function toFlixDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}.${m}.${y}`;
}

/**
 * Pre-filled search page of the French FlixBus shop.
 * - `shop.flixbus.fr`: the `.com` shop ignores `_locale=fr` and shows English and dollars.
 * - `backRideDate` is the parameter the shop reads for a round trip (`returnDate` is ignored).
 */
export function flixbusSearchUrl(departureCity: string, arrivalCity: string, date: string, returnDate?: string | null): string {
  const params = new URLSearchParams({
    departureCity,
    arrivalCity,
    rideDate: toFlixDate(date),
    adult: "1",
    _locale: "fr",
  });
  if (returnDate) params.set("backRideDate", toFlixDate(returnDate));
  return `https://shop.flixbus.fr/search?${params}`;
}

/**
 * Resolve a city name to a FlixBus city UUID, closest to the leg coordinates.
 * FlixBus' shop deep-link and search API need these internal UUIDs (a plain city
 * name won't do), so we resolve them via their public autocomplete server-side.
 */
export async function resolveFlixbusCityId(name: string, lat: number, lng: number): Promise<string | null> {
  const key = `flixbus:city:${name.trim().toLowerCase()}:${lat.toFixed(2)},${lng.toFixed(2)}`;
  try {
    return await memoize(key, CITY_ID_TTL_MS, async () => {
      const url = `https://global.api.flixbus.com/search/autocomplete/cities?q=${encodeURIComponent(
        name
      )}&lang=fr&country=FR`;
      const res = await fetch(url, {
        headers: FLIXBUS_HEADERS,
        signal: AbortSignal.timeout(pricesConfig.timeoutMs),
      });
      if (!res.ok) throw new Error(`FlixBus autocomplete HTTP ${res.status}`);

      const data = (await res.json()) as {
        id: string;
        location?: { lat: number; lon: number };
      }[];
      if (!Array.isArray(data) || !data.length) throw NOT_FOUND;

      const best = data
        .filter(c => c.id && c.location)
        .map(c => ({ id: c.id, d: haversineDistance({ lat, lng }, { lat: c.location!.lat, lng: c.location!.lon }) }))
        .sort((a, b) => a.d - b.d)[0];

      if (!best?.id) throw NOT_FOUND;
      return best.id;
    });
  } catch {
    return null;
  }
}
