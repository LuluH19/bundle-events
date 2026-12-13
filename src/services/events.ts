import type { Venue } from "@/src/types";
import { searchLocation } from "@/src/services/geocoding";
import { withTimeoutSignal } from "@/src/utils/abort";
import { addressVenue } from "@/src/utils/venue-suggestions";
import type { EventDateWindow } from "@/src/utils/event-dates";

const RECENT_SEARCHES_MAX = 50;
const EVENT_SEARCH_CLIENT_TIMEOUT_MS = 10_000;
const recentSearches = new Map<string, Venue[]>();
const recentAddresses = new Map<string, Venue[]>();

const searchKey = (query: string) => query.trim().toLowerCase();

function remember(store: Map<string, Venue[]>, key: string, venues: Venue[]) {
  store.set(key, venues);
  if (store.size > RECENT_SEARCHES_MAX) store.delete(store.keys().next().value as string);
}

export function cachedEventSearch(query: string): Venue[] | undefined {
  return recentSearches.get(searchKey(query));
}

export function cachedAddressSearch(query: string): Venue[] | undefined {
  return recentAddresses.get(searchKey(query));
}

export async function searchEvents(query: string, signal?: AbortSignal): Promise<Venue[]> {
  const key = searchKey(query);
  const hit = recentSearches.get(key);
  if (hit) return hit;
  const venues = await fetchVenues({ q: query }, signal);
  remember(recentSearches, key, venues);
  return venues;
}

export async function searchAddresses(query: string, signal?: AbortSignal): Promise<Venue[]> {
  const key = searchKey(query);
  const hit = recentAddresses.get(key);
  if (hit) return hit;
  const venues = (await searchLocation(query, signal)).map(addressVenue);
  remember(recentAddresses, key, venues);
  return venues;
}

export async function searchEventIdeas(cities: string[], category?: string, window?: EventDateWindow | null): Promise<Venue[]> {
  const params: Record<string, string> = { cities: cities.join(",") };
  if (category) params.category = category;
  if (window) {
    params.from = window.from;
    params.to = window.to;
  }
  return fetchVenues(params);
}

async function fetchVenues(params: Record<string, string>, signal?: AbortSignal): Promise<Venue[]> {
  const { signal: combined, cleanup } = withTimeoutSignal(signal, EVENT_SEARCH_CLIENT_TIMEOUT_MS);
  try {
    const res = await fetch(`/api/events/search?${new URLSearchParams(params)}`, { signal: combined });
    if (!res.ok) throw new Error(`Event search failed: ${res.status}`);
    const data: { venues?: Venue[] } = await res.json();
    return data.venues ?? [];
  } finally {
    cleanup();
  }
}
