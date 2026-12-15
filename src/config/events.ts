import { EVENT_CATEGORIES } from "@/src/utils/constants/event-categories";

export const eventsConfig = {
  ticketmaster: {
    get apiKey() {
      return process.env.TICKETMASTER_API_KEY?.trim() || "";
    },
    baseUrl: "https://app.ticketmaster.com/discovery/v2/events.json",
    countryCode: "FR",
    /** Prefer French copy, fall back to any locale so international tours in France are included. */
    locale: "fr-fr,fr,*",
  },
  openAgenda: {
    baseUrl: "https://public.opendatasoft.com/api/explore/v2.1/catalog/datasets/evenements-publics-openagenda/records",
    extraFilter: 'location_countrycode = "FR"',
  },
  openDataIdf: {
    baseUrl: "https://opendata.iledefrance.fr/api/explore/v2.1/catalog/datasets/evenements-publics-cibul/records",
    extraFilter: "",
  },
  timeoutMs: 6000,
  searchBudgetMs: { events: 2500, venues: 1500 },
  /** Secondary venue sources (Mapbox Search Box, Nominatim): a stuck one must not hold the whole search. */
  venueTimeoutMs: 4000,
  defaultLimit: 6,
  ideaKeywords: ["concert", "festival", "spectacle", "match"],
  ideaCategories: EVENT_CATEGORIES,
  ideasLimit: 8,
  eventsPageLimit: 12,
  maxEventSpanDays: 31,
} as const;
