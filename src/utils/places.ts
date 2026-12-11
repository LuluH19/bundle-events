import type { LatLng } from "@/src/types";
import { EVENT_CITY_COORDS } from "@/src/utils/constants/cities";
import { addDaysIso, isPastTime } from "@/src/utils/date";
import { haversineDistance } from "@/src/utils/algorithms/geodesic";

export const NEAR_CITY_MAX_KM = 80;
export const EVENT_PREFILL_MAX_DAYS = 3;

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
