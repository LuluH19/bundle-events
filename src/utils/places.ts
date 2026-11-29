import type { LatLng } from "@/src/types";
import { TOP_CITIES, type TopCity } from "@/src/utils/constants/top-cities";
import { addDaysIso } from "@/src/utils/date";
import { haversineDistance } from "@/src/utils/algorithms/geodesic";

export const REMOTE_SEARCH_MIN_CHARS = 3;
export const LOCAL_CITY_SUGGESTIONS_MAX = 5;
export const NEAR_CITY_MAX_KM = 80;
export const EVENT_PREFILL_MAX_DAYS = 3;

const TOWN_TYPES = new Set(["municipality", "place", "city", "town", "village", "locality", "district", "postcode", "region", "county", "state"]);

export function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function matchTopCities(query: string, max = LOCAL_CITY_SUGGESTIONS_MAX): TopCity[] {
  const q = normalizeText(query);
  if (!q) return [];
  const starts: TopCity[] = [];
  const contains: TopCity[] = [];
  for (const c of TOP_CITIES) {
    const name = normalizeText(c.name);
    if (name.startsWith(q) || c.postcode.startsWith(q)) starts.push(c);
    else if (name.split(" ").some((w) => w.startsWith(q))) contains.push(c);
  }
  return [...starts, ...contains].slice(0, max);
}

export function isTownType(type: string | undefined): boolean {
  return !!type && TOWN_TYPES.has(type.toLowerCase());
}

export function nearestCity(coords: LatLng, names: string[], maxKm = NEAR_CITY_MAX_KM): string | null {
  let best: { name: string; km: number } | null = null;
  for (const name of names) {
    const city = TOP_CITIES.find((c) => c.name === name);
    if (!city) continue;
    const km = haversineDistance(coords, city.coords);
    if (km <= maxKm && (!best || km < best.km)) best = { name, km };
  }
  return best?.name ?? null;
}

export function eventTripDates(start: string | undefined, end: string | undefined, today: string): { checkin: string; checkout: string } | null {
  if (!start) return null;
  const last = end && end >= start ? end : start;
  if (last < today) return null;
  const checkin = start >= today ? start : today;
  const span = Math.round((Date.parse(last) - Date.parse(checkin)) / 86_400_000);
  const checkout = span >= 1 && span <= EVENT_PREFILL_MAX_DAYS ? last : addDaysIso(checkin, 1);
  return { checkin, checkout };
}
