import type { HotelMapItem, LatLng, RouteOption, TripPreference } from "@/src/types";
import { CO2_GRAMS_PER_KM } from "@/src/utils/constants/transport";
import { haversineDistance } from "./geodesic";

export function optionCo2Kg(option: RouteOption): number {
  const grams = option.route.segments.reduce(
    (sum, seg) => sum + seg.distanceKm * CO2_GRAMS_PER_KM[seg.mode],
    0
  );
  return grams / 1000;
}

function minBy<T>(items: T[], score: (item: T) => number): T | null {
  let best: T | null = null;
  let bestScore = Infinity;
  for (const item of items) {
    const s = score(item);
    if (s < bestScore) {
      best = item;
      bestScore = s;
    }
  }
  return best;
}

export function pickOption(options: RouteOption[], preference: TripPreference): RouteOption | null {
  if (!options.length) return null;
  if (preference === "cheap") return minBy(options, (o) => o.price * 1000 + o.durationMin);
  if (preference === "green") return minBy(options, (o) => optionCo2Kg(o) * 1000 + o.durationMin);
  return minBy(options, (o) => o.durationMin * 1000 + o.price);
}

/** Old train/bus feeder estimates no longer exist. Keep the chosen intercity mode on reload. */
export function restoreOptionId(options: RouteOption[], id: string | null, preference: TripPreference): string | null {
  if (id && options.some(o => o.id === id)) return id;
  const mode = id?.match(/^(train|plane|bus)-(train|bus|transit)$/)?.[1];
  if (mode) {
    const alternatives = options.filter(o => o.mode === mode);
    const replacement = alternatives.find(o => o.accessMode === "transit") ?? pickOption(alternatives, preference);
    if (replacement) return replacement.id;
  }
  return pickOption(options, preference)?.id ?? null;
}

export function followPreference(
  options: RouteOption[],
  currentId: string | null,
  preference: TripPreference | null
): string | null {
  if (!options.length) return null;
  if (preference) return pickOption(options, preference)?.id ?? null;
  if (currentId && options.some((o) => o.id === currentId)) return currentId;
  return pickOption(options, "fast")?.id ?? null;
}

export function optionBadges(options: RouteOption[]): Record<string, TripPreference[]> {
  const badges: Record<string, TripPreference[]> = {};
  (["fast", "cheap", "green"] as TripPreference[]).forEach((pref) => {
    const best = pickOption(options, pref);
    if (best) badges[best.id] = [...(badges[best.id] ?? []), pref];
  });
  return badges;
}

function hotelScore(h: HotelMapItem): number {
  return h.rating ?? (h.stars ? h.stars * 2 : 0);
}

export function pickHotel(
  hotels: HotelMapItem[],
  venue: LatLng | null,
  preference: TripPreference,
  maxKm?: number
): HotelMapItem | null {
  const dist = (h: HotelMapItem) => (venue ? haversineDistance(h.coords, venue) : 0);
  const inRadius = maxKm == null ? hotels : hotels.filter((h) => dist(h) <= maxKm);
  const scope = inRadius.length ? inRadius : hotels;
  const priced = scope.filter((h) => h.pricePerNight != null);
  const pool = priced.length ? priced : scope;
  if (!pool.length) return null;

  if (preference === "cheap") {
    return minBy(pool, (h) => (h.pricePerNight ?? 0) * 1000 + dist(h));
  }
  return minBy(pool, (h) => dist(h) * 1000 - hotelScore(h));
}
