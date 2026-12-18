import { after, NextRequest } from "next/server";
import { LiteApiHotelAdapter, OverpassHotelAdapter } from "@/src/adapters/hotels";
import { apiCacheConfig, overpassConfig } from "@/src/config";
import { cached, peek, prime, type CacheStatus } from "@/src/lib/api-cache";
import type { HotelMapItem } from "@/src/types";
import { parisIsoDate } from "@/src/utils/date";
import { isIsoDate } from "@/src/utils/event-dates";

const liteapi = new LiteApiHotelAdapter();
const overpass = new OverpassHotelAdapter();

// ~110 m: users searching the same venue share one cache entry.
const round = (v: string) => Number(v).toFixed(3);

const MAX_RADIUS_KM = 50;
const MAX_STAY_MS = 90 * 24 * 60 * 60 * 1000;
const inRange = (v: string, max: number) => v.trim() !== "" && Number.isFinite(Number(v)) && Math.abs(Number(v)) <= max;

/**
 * Fallback chain, all without price beyond step 1 (the UI shows "Prix indisponible"):
 * 1. LiteAPI rates for these dates (fresh, cached, or stale copy);
 * 2. hotels LiteAPI last returned around this venue for any dates (no upstream call);
 * 3. OpenStreetMap hotels via Overpass (slow public instances, cached 7 days);
 * 4. empty list.
 * `X-Data-Source` and `X-Cache` headers tell which step answered.
 */
export async function GET(request: NextRequest) {
  const lat = request.nextUrl.searchParams.get("lat");
  const lng = request.nextUrl.searchParams.get("lng");
  const radiusParam = Number(request.nextUrl.searchParams.get("radius"));
  const radiusKm = String(radiusParam > 0 ? Math.min(radiusParam, MAX_RADIUS_KM) : 10);
  const checkin = request.nextUrl.searchParams.get("checkin");
  const checkout = request.nextUrl.searchParams.get("checkout");

  if (!lat || !lng || !inRange(lat, 90) || !inRange(lng, 180)) {
    return Response.json({ error: "lat and lng required" }, { status: 400 });
  }
  if (!isIsoDate(checkin) || !isIsoDate(checkout)) {
    return Response.json({ error: "checkin and checkout required (YYYY-MM-DD)" }, { status: 400 });
  }
  if (checkout <= checkin || Date.parse(checkout) - Date.parse(checkin) > MAX_STAY_MS) {
    return Response.json({ error: "checkout must be 1 to 90 nights after checkin" }, { status: 400 });
  }
  // LiteAPI sells no past night: reopening an old trip goes straight to the unpriced lists.
  const bookable = checkin >= (parisIsoDate(new Date().toISOString()) ?? "");

  const rLat = round(lat);
  const rLng = round(lng);

  const venueKey = `venue:${rLat}:${rLng}`;
  const { venueHotels } = apiCacheConfig.policies;

  try {
    const { data, status } = bookable ? await cached({
      provider: "liteapi",
      key: `rates:v2:${rLat}:${rLng}:${radiusKm}:${checkin}:${checkout}`,
      ...apiCacheConfig.policies.hotelRates,
      fetcher: () => liteapi.searchHotels({ lat: rLat, lng: rLng, radiusKm, checkin, checkout }),
    }) : { data: [], status: "miss" as const };
    if (data.length) {
      const sorted = [...data].sort((a, b) => (a.pricePerNight ?? Infinity) - (b.pricePerNight ?? Infinity));
      // Shared by every search around the venue: a small-radius call must not shrink it.
      if (status === "miss" && Number(radiusKm) === MAX_RADIUS_KM) {
        const primeTask = () => Promise.resolve(prime("liteapi", venueKey, withoutPrices(sorted), venueHotels.ttlMs)).catch(() => {});
        try {
          after(primeTask);
        } catch {
          void primeTask();
        }
      }
      return respond(sorted, "liteapi", status);
    }
  } catch {
    // LiteAPI down, over quota or circuit open, with nothing cached for these dates.
  }

  const known = await peek<HotelMapItem[]>("liteapi", venueKey, venueHotels.staleMs);
  if (known?.length) return respond(known, "liteapi-venue", "stale");

  const osmRadius = String(Math.min(Number(radiusKm) || 10, overpassConfig.maxRadiusKm));
  try {
    const { data, status } = await cached({
      provider: "overpass",
      key: `hotels:${rLat}:${rLng}:${osmRadius}`,
      ...apiCacheConfig.policies.osmHotels,
      fetcher: () => overpass.searchHotels({ lat: rLat, lng: rLng, radiusKm: osmRadius }),
    });
    return respond(data, "overpass", status);
  } catch {
    return respond([], "none", "miss");
  }
}

function respond(hotels: HotelMapItem[], source: string, status: CacheStatus) {
  const headers: Record<string, string> = { "X-Data-Source": source, "X-Cache": status };
  if (source !== "none") {
    headers["Cache-Control"] = "public, s-maxage=300, stale-while-revalidate=600";
  }
  return Response.json(hotels, { headers });
}

// Rates depend on dates: only the hotel itself (name, photo, coords, rating) is reusable.
function withoutPrices(hotels: HotelMapItem[]): HotelMapItem[] {
  return hotels.map((h) => ({ ...h, pricePerNight: undefined, currency: undefined }));
}
