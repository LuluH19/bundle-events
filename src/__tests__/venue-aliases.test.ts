import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_MAPBOX_TOKEN = "test-mapbox-token";
});
vi.mock("server-only", () => ({}));
vi.mock("@/src/lib/posthog-logs", () => ({ logApiDegraded: vi.fn() }));
vi.mock("@/src/lib/supabase/server", () => ({
  getSupabaseAdmin: () => {
    throw new Error("not configured");
  },
}));

import { resetApiCache } from "@/src/lib/api-cache";
import { mapTicketmasterEvents, TicketmasterEventAdapter } from "@/src/adapters/events/ticketmaster.adapter";
import { searchEventsAndVenues } from "@/src/services/event-search";
import { normalizeAliasKey, resolveVenueAlias, VENUE_ALIASES } from "@/src/utils/constants/venue-aliases";

const jsonResponse = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));

const mapboxAccorArena = {
  features: [
    {
      geometry: { coordinates: [2.3785, 48.8386] },
      properties: {
        mapbox_id: "accor-arena",
        poi_category_ids: ["arena", "concert_hall"],
        name: "Accor Arena",
        full_address: "8 Boulevard de Bercy, 75012 Paris, France",
        context: { place: { name: "Paris" } },
      },
    },
  ],
};

const ticketmasterOrelsan = {
  _embedded: {
    events: [
      {
        id: "evt-orelsan-1",
        name: "Orelsan — Tournée",
        dates: { start: { localDate: "2026-12-18", localTime: "20:00:00" }, status: { code: "onsale" } },
        _embedded: {
          venues: [
            {
              name: "Accor Arena",
              address: { line1: "8 Boulevard de Bercy" },
              postalCode: "75012",
              city: { name: "Paris" },
              location: { latitude: "48.8386", longitude: "2.3785" },
            },
          ],
        },
      },
    ],
  },
};

const openAgendaFallback = {
  results: [
    {
      uid: "oa-123",
      title_fr: "Concert Orelsan",
      daterange_fr: "18 décembre 2026",
      location_name: "Accor Arena",
      location_address: "8 Boulevard de Bercy",
      location_city: "Paris",
      location_coordinates: { lat: 48.8386, lon: 2.3785 },
      firstdate_begin: "2026-12-18T19:00:00+00:00",
      lastdate_end: "2026-12-18T22:00:00+00:00",
    },
  ],
};

describe("VENUE_ALIASES & resolveVenueAlias (issue #191)", () => {
  it("a des clés déjà normalisées et des noms canoniques non vides", () => {
    for (const [key, canonical] of Object.entries(VENUE_ALIASES)) {
      expect(normalizeAliasKey(key)).toBe(key);
      expect(canonical.trim().length).toBeGreaterThan(0);
    }
  });

  it.each([
    ["Bercy", "Accor Arena"],
    ["BERCY", "Accor Arena"],
    ["  bercy  ", "Accor Arena"],
    ["Paris Bercy", "Accor Arena"],
    ["Paris-Bercy", "Accor Arena"],
    ["POPB", "Accor Arena"],
    ["P.O.P.B.", "Accor Arena"],
    ["AccorHotels Arena", "Accor Arena"],
    ["U Arena", "Paris La Défense Arena"],
    ["La Défense Arena", "Paris La Défense Arena"],
    ["SDF", "Stade de France"],
    ["S.D.F.", "Stade de France"],
    ["Stade Vel", "Stade Vélodrome"],
    ["Stade des Lumières", "Groupama Stadium"],
    ["Parc OL", "Groupama Stadium"],
    ["Pierre-Mauroy", "Stade Pierre-Mauroy"],
    ["Matmut Atlantique", "Stade Atlantique"],
    ["Île Seguin", "La Seine Musicale"],
  ])("résout %s -> %s", (input, expected) => {
    expect(resolveVenueAlias(input)).toBe(expected);
  });

  it("renvoie null pour les requêtes sans alias, les noms actuels ambigus et les clés de prototype", () => {
    expect(resolveVenueAlias("Orelsan")).toBeNull();
    expect(resolveVenueAlias("Paris")).toBeNull();
    expect(resolveVenueAlias("Decathlon Arena")).toBeNull();
    expect(resolveVenueAlias("Vélodrome")).toBeNull();
    expect(resolveVenueAlias("")).toBeNull();
    expect(resolveVenueAlias("   ")).toBeNull();
    expect(resolveVenueAlias("constructor")).toBeNull();
    expect(resolveVenueAlias("toString")).toBeNull();
  });
});

describe("searchEventsAndVenues — alias, Ticketmaster et logging d'erreur (issue #191)", () => {
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    resetApiCache();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    warnSpy.mockRestore();
  });

  it("résout « Bercy » et ses variantes en Accor Arena, saute la recherche par ville et partage le cache", async () => {
    vi.stubEnv("TICKETMASTER_API_KEY", "tm-key");
    fetchMock.mockImplementation((url) => {
      if (url.includes("api.mapbox.com")) return jsonResponse(mapboxAccorArena);
      if (url.includes("app.ticketmaster.com")) return jsonResponse({});
      return jsonResponse({ results: [] });
    });

    const res = await searchEventsAndVenues("Bercy");
    expect(res.venues.map((v) => v.name)).toContain("Accor Arena");
    expect(res.venues[0].name).toBe("Accor Arena");

    const mapboxUrls = fetchMock.mock.calls.map(([u]) => String(u)).filter((u) => u.includes("api.mapbox.com"));
    expect(mapboxUrls).toHaveLength(1);
    expect(new URL(mapboxUrls[0]).searchParams.get("q")).toBe("Accor Arena");

    // Ticketmaster receives only a single keyword search (no eventsInCity and no redundant city retry).
    const tmUrls = fetchMock.mock.calls.map(([u]) => new URL(String(u))).filter((u) => u.hostname === "app.ticketmaster.com");
    expect(tmUrls).toHaveLength(1);
    expect(tmUrls[0].searchParams.get("keyword")).toBe("Accor Arena");
    expect(tmUrls[0].searchParams.has("city")).toBe(false);

    // Another alias ("Paris-Bercy") hits the exact same cache entry without calling Mapbox or Ticketmaster again.
    const second = await searchEventsAndVenues("Paris-Bercy");
    expect(second.venues[0].name).toBe("Accor Arena");
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes("api.mapbox.com"))).toHaveLength(1);
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes("app.ticketmaster.com"))).toHaveLength(1);
  });

  it("renvoie les résultats Ticketmaster pour un artiste en tournée en France quand la clé est configurée", async () => {
    vi.stubEnv("TICKETMASTER_API_KEY", "tm-live-secret-key");
    fetchMock.mockImplementation((url) => {
      const u = new URL(url);
      if (url.includes("app.ticketmaster.com")) {
        if (u.searchParams.get("keyword") === "Orelsan") return jsonResponse(ticketmasterOrelsan);
        return jsonResponse({});
      }
      if (url.includes("api.mapbox.com")) return jsonResponse({ features: [] });
      return jsonResponse({ results: [] });
    });

    const res = await searchEventsAndVenues("Orelsan");
    expect(res.eventSource).toBe("ticketmaster");
    expect(res.venues[0].id).toBe("tm-evt-orelsan-1");
    expect(res.venues[0].name).toBe("Orelsan — Tournée");

    const tmKeywordCall = fetchMock.mock.calls
      .map(([u]) => new URL(String(u)))
      .find((u) => u.hostname === "app.ticketmaster.com" && u.searchParams.get("keyword") === "Orelsan");
    expect(tmKeywordCall).toBeDefined();
    expect(tmKeywordCall?.searchParams.get("countryCode")).toBe("FR");
    expect(tmKeywordCall?.searchParams.get("locale")).toBe("fr-fr,fr,*");
  });

  it("journalise l'échec d'un fournisseur sans fuiter la clé API, bascule sur OpenAgenda et ne met pas en cache l'erreur", async () => {
    const secret = "tm-super-secret-value-999";
    vi.stubEnv("TICKETMASTER_API_KEY", secret);
    let tmCalls = 0;

    fetchMock.mockImplementation((url) => {
      if (url.includes("app.ticketmaster.com")) {
        tmCalls += 1;
        return jsonResponse({ fault: { faultstring: "Rate limit exceeded" } }, 429);
      }
      if (url.includes("evenements-publics-openagenda")) return jsonResponse(openAgendaFallback);
      if (url.includes("api.mapbox.com")) return jsonResponse({ features: [] });
      return jsonResponse({ results: [] });
    });

    const res = await searchEventsAndVenues("Bercy");
    expect(res.eventSource).toBe("openagenda");
    expect(res.venues.some((v) => v.name === "Concert Orelsan")).toBe(true);

    // Logged once by api-cache (throttled), not duplicated by fallback.ts.
    const logged: string[] = warnSpy.mock.calls.map((args: unknown[]) => args.map(String).join(" "));
    const tmLogs = logged.filter((msg) => msg.includes("ticketmaster"));
    expect(tmLogs).toHaveLength(1);
    expect(tmLogs[0]).toContain("429");
    for (const msg of logged) {
      expect(msg).not.toContain(secret);
    }

    // Circuit breaker opens after 3 failures (apiCacheConfig.breaker.failureThreshold = 3):
    // a second call after 1 failure must retry Ticketmaster instead of reading a cached [].
    expect(tmCalls).toBe(1);
    await searchEventsAndVenues("Bercy");
    expect(tmCalls).toBe(2);
  });

  it("masque la clé API même si fetch rejette avec l'URL complète contenant apikey", async () => {
    const secret = "tm-url-leak-secret-777";
    vi.stubEnv("TICKETMASTER_API_KEY", secret);
    fetchMock.mockImplementation((url) => {
      if (url.includes("app.ticketmaster.com")) {
        return Promise.reject(new TypeError("fetch failed", { cause: new Error(`connect ECONNREFUSED ${url}`) }));
      }
      if (url.includes("api.mapbox.com")) return jsonResponse({ features: [] });
      return jsonResponse({ results: [] });
    });

    await searchEventsAndVenues("Bercy");
    const logged: string[] = warnSpy.mock.calls.map((args: unknown[]) => args.map(String).join(" "));
    expect(logged.some((msg) => msg.includes("[REDACTED]"))).toBe(true);
    for (const msg of logged) {
      expect(msg).not.toContain(secret);
    }
  });

  it("rejette une réponse Ticketmaster 200 mal formée ou enveloppe d'erreur sans la mettre en cache", async () => {
    vi.stubEnv("TICKETMASTER_API_KEY", "tm-key");
    const adapter = new TicketmasterEventAdapter();
    for (const badPayload of [
      { _embedded: { events: { bad: true } } },
      { _embedded: {} },
      { page: { totalElements: 1 } },
      { fault: { faultstring: "Unexpected error" } },
      { error: "unavailable" },
    ]) {
      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(badPayload), { status: 200 }));
      await expect(adapter.searchEvents({ query: "Orelsan" })).rejects.toThrow("Ticketmaster error");
    }

    let tmCalls = 0;
    fetchMock.mockImplementation((url) => {
      if (url.includes("app.ticketmaster.com")) {
        tmCalls += 1;
        if (tmCalls === 1) return jsonResponse({ page: { totalElements: 1 } }, 200);
        if (tmCalls === 2) return jsonResponse({ error: "unavailable" }, 200);
        return jsonResponse(ticketmasterOrelsan, 200);
      }
      if (url.includes("api.mapbox.com")) return jsonResponse({ features: [] });
      return jsonResponse({ results: [] });
    });

    // First two malformed 200 responses must fail and NOT be cached as [].
    const first = await searchEventsAndVenues("Bercy");
    expect(first.eventSource).toBeNull();
    const second = await searchEventsAndVenues("Bercy");
    expect(second.eventSource).toBeNull();
    // Third call recovers cleanly from Ticketmaster.
    const third = await searchEventsAndVenues("Bercy");
    expect(third.eventSource).toBe("ticketmaster");
    expect(tmCalls).toBe(3);
  });

  it("accepte une page Ticketmaster 200 légitimement vide sans _embedded", async () => {
    vi.stubEnv("TICKETMASTER_API_KEY", "tm-key");
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ page: { totalElements: 0 } }), { status: 200 }));
    await expect(new TicketmasterEventAdapter().searchEvents({ query: "Inconnu" })).resolves.toEqual([]);
  });

  it("écarte les événements Ticketmaster null, sans nom ou hors bornes sans perdre les événements valides", () => {
    const valid = ticketmasterOrelsan._embedded.events[0];
    const venues = mapTicketmasterEvents([
      null as unknown as typeof valid,
      {
        id: "empty-lng",
        name: "Concert",
        _embedded: { venues: [{ name: "Salle", location: { latitude: "48.8386", longitude: "" } }] },
      },
      {
        id: "oob-coords",
        name: "Concert hors bornes",
        _embedded: { venues: [{ name: "Salle", location: { latitude: "123", longitude: "200" } }] },
      },
      {
        id: "empty-name",
        name: "   ",
        _embedded: { venues: [{ name: "Salle", location: { latitude: "48.8386", longitude: "2.3785" } }] },
      },
      valid,
    ]);
    expect(venues).toHaveLength(1);
    expect(venues[0].id).toBe("tm-evt-orelsan-1");
  });
});
