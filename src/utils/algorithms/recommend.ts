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

function minByCompare<T>(items: T[], compare: (a: T, b: T) => number): T | null {
  if (!items.length) return null;
  let best = items[0];
  for (let i = 1; i < items.length; i++) {
    if (compare(items[i], best) < 0) best = items[i];
  }
  return best;
}

export function pickOption(options: RouteOption[], preference: TripPreference): RouteOption | null {
  if (!options.length) return null;
  if (preference === "cheap") {
    return minByCompare(options, (a, b) => a.price - b.price || a.durationMin - b.durationMin);
  }
  if (preference === "green") {
    const withCo2 = options.map((o) => ({ o, co2: optionCo2Kg(o) }));
    return minByCompare(withCo2, (a, b) => a.co2 - b.co2 || a.o.durationMin - b.o.durationMin)?.o ?? null;
  }
  return minByCompare(options, (a, b) => a.durationMin - b.durationMin || a.price - b.price);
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
  const entries = hotels.map((h) => ({ h, d: venue ? haversineDistance(h.coords, venue) : 0 }));
  const inRadius = maxKm == null ? entries : entries.filter((e) => e.d <= maxKm);
  const scope = inRadius.length ? inRadius : entries;
  const priced = scope.filter((e) => e.h.pricePerNight != null);
  const pool = priced.length ? priced : scope;
  if (!pool.length) return null;

  if (preference === "cheap") {
    return minByCompare(pool, (a, b) => (a.h.pricePerNight ?? 0) - (b.h.pricePerNight ?? 0) || a.d - b.d)?.h ?? null;
  }
  return minByCompare(pool, (a, b) => a.d - b.d || hotelScore(b.h) - hotelScore(a.h))?.h ?? null;
}
