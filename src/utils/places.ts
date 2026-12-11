import type { LatLng } from "@/src/types";
import { EVENT_CITIES, EVENT_CITY_COORDS } from "@/src/utils/constants/cities";
import { addDaysIso, isPastTime } from "@/src/utils/date";
import { haversineDistance } from "@/src/utils/algorithms/geodesic";
import { normalizeName } from "@/src/utils/algorithms/venue-dedupe";

export const NEAR_CITY_MAX_KM = 80;
export const EVENT_PREFILL_MAX_DAYS = 3;
const CITY_TYPO_MIN_CHARS = 4;

function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

export function cityFromQuery(query: string, cities: string[] = EVENT_CITIES): string {
  const typed = query.trim();
  const q = normalizeName(typed);
  if (q.length < CITY_TYPO_MIN_CHARS) return typed;
  const allowed = q.length <= 5 ? 1 : 2;
  let best: { city: string; distance: number } | null = null;
  for (const city of cities) {
    const distance = editDistance(q, normalizeName(city));
    if (distance <= allowed && (!best || distance < best.distance)) best = { city, distance };
  }
  return best ? best.city : typed;
}

const ADDRESS_HINT = /^\s*\d|\b\d{5}\b|(^|\s)(rue|avenue|av|boulevard|bd|place|chemin|all[ée]e|quai|impasse|route|cours|square|lieu-dit)(\s|$)/i;

export function looksLikeAddress(query: string): boolean {
  return ADDRESS_HINT.test(query);
}

export function nearestCity(coords: LatLng, names: string[], maxKm = NEAR_CITY_MAX_KM): string | null {
  let best: { name: string; km: number } | null = null;
  for (const name of names) {
    const center = EVENT_CITY_COORDS[name];
    if (!center) continue;
    const km = haversineDistance(coords, center);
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

export function eventArriveBy(start: string | undefined, startTime: string | undefined, checkin: string, now: Date): string {
  if (!start || !startTime || checkin !== start) return "";
  return isPastTime(checkin, startTime, now) ? "" : startTime;
}
