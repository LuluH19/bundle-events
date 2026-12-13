import type { EventProvider, EventSearchCriteria, Venue } from "@/src/types";
import { apiCacheConfig, eventsConfig, mapboxConfig, type ApiProvider } from "@/src/config";
import { cached } from "@/src/lib/api-cache";
import {
  MapboxVenueAdapter,
  OpenAgendaEventAdapter,
  OpenDataEventAdapter,
  OsmVenueAdapter,
  TicketmasterEventAdapter,
} from "@/src/adapters/events";
import { firstNonEmpty, firstNonEmptyParallel, withBudget } from "@/src/utils/fallback";
import { capitalizeFirst } from "@/src/utils/format";
import { cityFromQuery } from "@/src/utils/places";
import { resolveVenueAlias } from "@/src/utils/constants/venue-aliases";
import { dedupeVenues, isInCity, rankVenues } from "@/src/utils/algorithms/venue-dedupe";
import { isDatedEvent, isInDateWindow, type EventDateWindow } from "@/src/utils/event-dates";

interface Source {
  name: ApiProvider;
  adapter: EventProvider;
  policy: { ttlMs: number; staleMs: number };
  /** False when the provider has no key: skipped without a cache lookup or usage count. */
  enabled?: () => boolean;
}

const { events: eventPolicy, venues: venuePolicy } = apiCacheConfig.policies;

const eventChain: Source[] = [
  {
    name: "ticketmaster",
    adapter: new TicketmasterEventAdapter(),
    policy: eventPolicy,
    enabled: () => !!eventsConfig.ticketmaster.apiKey,
  },
  { name: "openagenda", adapter: new OpenAgendaEventAdapter(), policy: eventPolicy },
  { name: "opendata-idf", adapter: new OpenDataEventAdapter(), policy: eventPolicy },
];

const venueProviders: Source[] = [
  { name: "mapbox", adapter: new MapboxVenueAdapter(), policy: venuePolicy, enabled: () => !!mapboxConfig.token },
  { name: "nominatim", adapter: new OsmVenueAdapter(), policy: venuePolicy },
];

const normalise = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Shared cache per provider (issue #153): a failure still throws, so the chain moves on. */
async function searchSource({ name, adapter, policy, enabled }: Source, criteria: EventSearchCriteria): Promise<Venue[]> {
  if (enabled && !enabled()) return [];
  const version = name === "ticketmaster" ? "v7" : "v6";
  const key = `events:${version}:${normalise(criteria.query)}:${normalise(criteria.city ?? "")}:${criteria.limit ?? ""}:${(criteria.keywords ?? []).join("+")}:${criteria.from ?? ""}:${criteria.to ?? ""}`;
  // These adapters throw on failure, so an empty list is a real answer: cache it too,
  // otherwise every query without results (e.g. a venue name used as a city) calls again.
  const { data } = await cached({
    provider: name,
    key,
    ...policy,
    fetcher: () => adapter.searchEvents(criteria),
    shouldStore: () => true,
  });
  return data;
}

const withTitle = (venues: Venue[]): Venue[] => venues.map((v) => ({ ...v, name: capitalizeFirst(v.name) }));

export interface EventSearchResult {
  venues: Venue[];
  eventSource: string | null;
}

const NO_RESULT = { source: null, value: [] as Venue[] };

export async function searchEventsAndVenues(query: string): Promise<EventSearchResult> {
  const trimmed = query.trim();
  if (!trimmed) return { venues: [], eventSource: null };

  const aliased = resolveVenueAlias(trimmed);
  const searchQuery = aliased ?? trimmed;
  const { events: eventBudget, venues: venueBudget } = eventsConfig.searchBudgetMs;
  const [inCity, eventResult, placeResult] = await Promise.all([
    aliased
      ? Promise.resolve([] as Venue[])
      : withBudget(eventsInCity(cityFromQuery(searchQuery), eventsConfig.defaultLimit), eventBudget, [] as Venue[]),
    withBudget(
      firstNonEmptyParallel(eventChain.map((source) => ({ name: source.name, run: () => searchSource(source, { query: searchQuery }) }))),
      eventBudget,
      NO_RESULT
    ),
    withBudget(
      firstNonEmpty(venueProviders.map((source) => ({ name: source.name, run: () => searchSource(source, { query: searchQuery }) }))),
      venueBudget,
      NO_RESULT
    ),
  ]);
  const places = placeResult.value;
  return {
    venues: withTitle(dedupeVenues([...inCity, ...rankVenues(dedupeVenues([...eventResult.value, ...places]), searchQuery)])),
    eventSource: eventResult.source,
  };
}

export type EventCategory = (typeof eventsConfig.ideaCategories)[number];

export function findEventCategory(id: string | null | undefined): EventCategory | undefined {
  return eventsConfig.ideaCategories.find((c) => c.id === id);
}

async function eventsInCity(city: string, limit: number, category?: EventCategory, window?: EventDateWindow): Promise<Venue[]> {
  const criteria: EventSearchCriteria = {
    query: city,
    city,
    limit,
    keywords: category?.keywords,
    ticketmasterClassification: category && "ticketmaster" in category ? category.ticketmaster : undefined,
    ...(window ? { from: window.from, to: window.to } : {}),
  };
  const { value } = await firstNonEmptyParallel(
    eventChain.map((source) => ({
      name: source.name,
      run: async () => (await searchSource(source, criteria)).filter(
          (v) => isInCity(v, city) && isDatedEvent(v, eventsConfig.maxEventSpanDays) && isInDateWindow(v, window ?? null)
        ),
    }))
  );
  return value;
}

export function interleave<T>(lists: T[][], max: number): T[] {
  const out: T[] = [];
  for (let i = 0; out.length < max && lists.some((l) => i < l.length); i++) {
    for (const list of lists) {
      if (i < list.length && out.length < max) out.push(list[i]);
    }
  }
  return out;
}

export async function searchEventIdeas(cities: string[], category?: EventCategory, window?: EventDateWindow): Promise<Venue[]> {
  const max = eventsConfig.ideasLimit;
  const perCity = cities.length > 1 ? Math.max(2, Math.ceil(max / cities.length)) : max;
  const lists = await Promise.all(cities.map((c) => eventsInCity(c, perCity, category, window).catch(() => [])));
  return withTitle(dedupeVenues(interleave(lists, max)));
}

export interface CityEvents {
  city: string;
  events: Venue[];
}

export async function listCityEvents(cities: string[], perCity: number): Promise<CityEvents[]> {
  const lists = await Promise.all(cities.map((c) => eventsInCity(c, perCity).catch(() => [] as Venue[])));
  return cities.map((city, i) => ({ city, events: withTitle(dedupeVenues(lists[i])) }));
}
