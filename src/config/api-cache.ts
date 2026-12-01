export type ApiProvider =
  | "sncf"
  | "liteapi"
  | "travelpayouts"
  | "overpass"
  | "ticketmaster"
  | "openagenda"
  | "opendata-idf"
  | "mapbox"
  | "nominatim"
  | "flixbus"
  | "sncf-opendata"
  | "prix-carburants"
  | "trainline";

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

function dailyLimit(value: string | undefined): number | undefined {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export const apiCacheConfig = {
  /** In-memory entries kept per server instance (oldest evicted first). */
  memoryMaxEntries: 500,
  /** Supabase read budget: past it, the request goes upstream as if the cache were empty. */
  storeTimeoutMs: 1500,
  /** After a Supabase error (e.g. table not created yet), skip the store for this long. */
  storeRetryMs: 5 * MIN,
  /**
   * After a Supabase timeout, skip the store only this long (issue #180): a slow first
   * request after a cold start must not cost five minutes of shared cache.
   */
  storeTimeoutRetryMs: 30 * 1000,
  /** Store calls slower than this are logged with their duration, to measure real latency. */
  storeSlowLogMs: 800,
  /** Consecutive upstream failures that open the circuit, and how long it stays open. */
  breaker: { failureThreshold: 3, cooldownMs: MIN },
  /** Minimum gap between two identical "degraded" logs (provider + reason). */
  degradedLogIntervalMs: MIN,
  /**
   * Requests per client IP, per route and per server instance (in memory, best effort):
   * one client hammering a provider route cannot burn the shared daily quota alone.
   * A trip page makes a few dozen calls, far below this.
   */
  perIp: { max: 120, windowMs: MIN },
  /** Optional daily upstream-call quotas. Unset = unlimited (calls are still counted). */
  dailyLimits: {
    sncf: dailyLimit(process.env.API_DAILY_LIMIT_SNCF),
    liteapi: dailyLimit(process.env.API_DAILY_LIMIT_LITEAPI),
    travelpayouts: dailyLimit(process.env.API_DAILY_LIMIT_TRAVELPAYOUTS),
    overpass: dailyLimit(process.env.API_DAILY_LIMIT_OVERPASS),
    ticketmaster: dailyLimit(process.env.API_DAILY_LIMIT_TICKETMASTER),
    openagenda: dailyLimit(process.env.API_DAILY_LIMIT_OPENAGENDA),
    "opendata-idf": dailyLimit(process.env.API_DAILY_LIMIT_OPENDATA_IDF),
    mapbox: dailyLimit(process.env.API_DAILY_LIMIT_MAPBOX),
    nominatim: dailyLimit(process.env.API_DAILY_LIMIT_NOMINATIM),
    flixbus: dailyLimit(process.env.API_DAILY_LIMIT_FLIXBUS),
    "sncf-opendata": dailyLimit(process.env.API_DAILY_LIMIT_SNCF_OPENDATA),
    "prix-carburants": dailyLimit(process.env.API_DAILY_LIMIT_PRIX_CARBURANTS),
    trainline: dailyLimit(process.env.API_DAILY_LIMIT_TRAINLINE),
  } satisfies Record<ApiProvider, number | undefined>,
  /** ttl = fresh lifetime; stale = extra time an expired entry may still be served when the provider fails. */
  policies: {
    stations: { ttlMs: 7 * DAY, staleMs: 30 * DAY },
    routeGeometry: { ttlMs: 7 * DAY, staleMs: 30 * DAY },
    trainTimetable: { ttlMs: 10 * MIN, staleMs: 2 * HOUR },
    trainDuration: { ttlMs: 6 * HOUR, staleMs: 30 * DAY },
    flights: { ttlMs: 3 * HOUR, staleMs: DAY },
    hotelRates: { ttlMs: HOUR, staleMs: DAY },
    /** Hotels last seen by LiteAPI around a venue, prices stripped: date-independent fallback. */
    venueHotels: { ttlMs: 30 * DAY, staleMs: 30 * DAY },
    osmHotels: { ttlMs: 7 * DAY, staleMs: 30 * DAY },
    /** Upcoming events (search and city ideas): same answer for every user for a few hours. */
    events: { ttlMs: 6 * HOUR, staleMs: 7 * DAY },
    /** Venue POIs (Mapbox Search Box, Nominatim): places barely change. */
    venues: { ttlMs: 7 * DAY, staleMs: 30 * DAY },
    /** Live fare per leg and departure hour (`/api/prices/bus`, Trainline in `/api/prices/train`). */
    priceQuote: { ttlMs: 30 * MIN, staleMs: DAY },
    /** SNCF fare-grid quote per pair of leg ends: the grids do not depend on the date. */
    tariffQuote: { ttlMs: DAY, staleMs: 30 * DAY },
    /** SNCF open data lists (stations with coordinates, stations present in the fare grids). */
    tariffStations: { ttlMs: DAY, staleMs: 30 * DAY },
    /** FlixBus city ids and Trainline location URNs looked up by name (booking links, live fares). */
    placeIds: { ttlMs: 30 * DAY, staleMs: 30 * DAY },
    /** National average pump prices. */
    fuel: { ttlMs: DAY, staleMs: 30 * DAY },
  },
} as const;
