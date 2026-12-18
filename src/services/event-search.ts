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
import { catalogIndex, cityCatalog } from "./event-catalog";
import { normalizeName } from "@/src/utils/algorithms/venue-dedupe";
import { parisIsoDate } from "@/src/utils/date";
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
  const term = normalizeName(query);
  const { events: eventBudget, venues: venueBudget } = eventsConfig.searchBudgetMs;
  const [inCity, eventResult, placeResult, catalog] = await Promise.all([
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
    term.length >= 3 ? catalogIndex() : Promise.resolve(null),
  ]);
  const museums = catalog
    ? catalog.museums.filter((m) => normalizeName(m.name).includes(term)).slice(0, eventsConfig.defaultLimit)
    : [];
  const places = [...museums.map(museumVenue), ...placeResult.value];
  return {
    venues: withTitle(dedupeVenues([...inCity, ...rankVenues(dedupeVenues([...eventResult.value, ...places]), searchQuery)])),
    eventSource: eventResult.source,
  };
}

export type EventCategory = (typeof eventsConfig.ideaCategories)[number];

export function findEventCategory(id: string | null | undefined): EventCategory | undefined {
  return eventsConfig.ideaCategories.find((c) => c.id === id);
}

function museumVenue({ id, name, address, city, coords }: Venue): Venue {
  return { id, name, address, city, coords, dateLabel: "Horaires à vérifier auprès du musée" };
}

async function eventsInCity(city: string, limit: number, category?: EventCategory, window?: EventDateWindow): Promise<Venue[]> {
  if (category?.id === "musee" && !window) {
    const term = normalizeName(city);
    return (await catalogIndex()).museums.filter((m) => normalizeName(m.city) === term).slice(0, limit).map(museumVenue);
  }
  const criteria: EventSearchCriteria = {
    query: city,
    city,
    limit,
    keywords: category?.keywords,
    ticketmasterClassification: category && "ticketmaster" in category ? category.ticketmaster : undefined,
    ...(window ? { from: window.from, to: window.to } : {}),
  };
  // Ticketmaster ignores category keywords on city searches.
  const sources = eventChain.filter(
    (source) => source.name !== "ticketmaster" || !category || criteria.ticketmasterClassification
  );
  let agendaResponded = false;
  const { value } = await firstNonEmptyParallel(
    sources.map((source) => ({
      name: source.name,
      run: async () => {
        const venues = await searchSource(source, criteria);
        if (source.name === "openagenda") agendaResponded = true;
        return venues.filter(
          (v) => isInCity(v, city) && isDatedEvent(v, eventsConfig.maxEventSpanDays) && isInDateWindow(v, window ?? null)
        );
      },
    }))
  );
  if (value.length >= limit) return value;
  const today = parisIsoDate(new Date().toISOString());
  if (!today || today > "2027-12-31" || (window && (window.to < "2027" || window.from > "2027-12-31"))) return value;
  const local: Venue[] = [];
  for (const e of await cityCatalog(city).catch(() => [])) {
    if (category && !e.categories[category.id]) continue;
    // Do not resurrect OpenAgenda entries removed from its live feed.
    if (agendaResponded && e.id.startsWith("oa-")) continue;
    for (const [start, end] of e.periods) {
      const startDate = start.slice(0, 10);
      const endDate = end.slice(0, 10);
      if (startDate <= today || startDate < "2027-01-01") continue;
      const dates = { startDate, endDate };
      if (!isDatedEvent(dates, eventsConfig.maxEventSpanDays) || !isInDateWindow(dates, window ?? null)) continue;
      const startTime = start.slice(11, 16) || e.startTime;
      const dateLabel = startDate.split("-").reverse().join("/") + (startTime ? " à " + startTime : "");
      const { id, name, address, coords, city } = e;
      local.push({ id, name, address, coords, city, ...dates, startTime, dateLabel });
      break;
    }
  }
  local.sort((a, b) => a.startDate!.localeCompare(b.startDate!));
  return dedupeVenues([...value, ...local.slice(0, limit * 2)]).slice(0, limit);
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
