import type { Venue } from "@/src/types";

export const MAJOR_EVENT_MIN_SCORE = 3;
export const MAJOR_EVENT_CAPACITY = 5000;
export const FEATURED_EVENTS_MAX = 3;

export function eventProminence(v: Venue): number {
  const d = v.details;
  if (!v.startDate || d?.status === "cancelled") return 0;
  let score = 0;
  if (d?.performers?.length) score += 2;
  if (d?.price) score += 1;
  if (d?.image) score += 1;
  if ((v.capacity ?? 0) >= MAJOR_EVENT_CAPACITY) score += 2;
  return score;
}

export function isMajorEvent(v: Venue): boolean {
  return eventProminence(v) >= MAJOR_EVENT_MIN_SCORE;
}

export function featureMajorEvents(venues: Venue[], max = FEATURED_EVENTS_MAX): { featured: Venue[]; rest: Venue[] } {
  const featured = venues
    .map((v, i) => ({ v, i, score: eventProminence(v) }))
    .filter((x) => x.score >= MAJOR_EVENT_MIN_SCORE)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, max)
    .map((x) => x.v);
  const ids = new Set(featured.map((v) => v.id));
  return { featured, rest: venues.filter((v) => !ids.has(v.id)) };
}
