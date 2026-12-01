import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { FlightInfo, PriceLeg, RouteOption, TrainJourney } from "@/src/types";

vi.mock("server-only", () => ({}));
vi.mock("@/src/lib/posthog-logs", () => ({ logApiDegraded: vi.fn() }));
vi.mock("@/src/lib/supabase/server", () => ({
  getSupabaseAdmin: () => {
    throw new Error("not configured");
  },
}));

const { nearbySncfStations } = vi.hoisted(() => ({ nearbySncfStations: vi.fn() }));
vi.mock("@/src/lib/sncf-stations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/src/lib/sncf-stations")>()),
  nearbySncfStations,
}));

import { sncfTariffQuote } from "@/src/adapters/prices/sncf-tariffs.adapter";
import { fetchFlightInfo, fetchTrainInfo } from "@/src/services/travel";
import { cached, resetApiCache } from "@/src/lib/api-cache";
import { apiCacheConfig } from "@/src/config";
import { legTimesNote } from "@/src/utils/trip";

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

describe("sncfTariffQuote: « no fare » vs outage (#153)", () => {
  const leg: PriceLeg = {
    from: { name: "Paris", coords: { lat: 48.8443, lng: 2.3744 } },
    to: { name: "Lyon", coords: { lat: 45.7606, lng: 4.8593 } },
    datetime: "2026-12-10T08:00",
  };
  // Navitia ids no longer carry a UIC code (late 2026): open data is the only UIC source.
  const navitia = [{ id: "n", name: "n", sncfId: "stop_area:SNC:FR::LMU:6af3bc70-cb0a-11e8-8bfa-f784c1c7c611:", coords: { lat: 0, lng: 0 }, dist: 1 }];
  const stationRows = [
    { codes_uic: "87686006", position_geographique: { lat: 48.8448, lon: 2.3735 } },
    { codes_uic: "87723197", position_geographique: { lat: 45.7605, lon: 4.8594 } },
  ];

  /**
   * `stations` / `priced`: open-data station list and priced-station list, or an HTTP status.
   * `grids[i]`: records answered by the i-th fare grid query, or an HTTP status.
   */
  function stubOpenData({ stations = 200, priced = 200, grids }: { stations?: number; priced?: number; grids: (Record<string, unknown>[] | number)[] }) {
    let grid = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url.includes("/gares-de-voyageurs/exports/json")) return stations === 200 ? json(stationRows) : json({}, stations);
        if (url.includes("/exports/json")) return priced === 200 ? json([{ uic: "87686006" }, { uic: "87723197" }]) : json({}, priced);
        const answer = grids[grid++ % grids.length];
        return typeof answer === "number" ? json({}, answer) : json({ results: answer });
      })
    );
  }

  beforeEach(() => {
    resetApiCache();
    nearbySncfStations.mockReset();
    nearbySncfStations.mockResolvedValue(navitia);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("returns the cheapest fare from the grids", async () => {
    stubOpenData({ grids: [[{ prix_minimum: 25, prix_maximum: 110 }], []] });
    expect(await sncfTariffQuote(leg)).toEqual({ amount: 25, max: 110, source: "tariff", provider: "SNCF" });
  });

  it("returns null when every grid answered without a fare", async () => {
    stubOpenData({ grids: [[], []] });
    expect(await sncfTariffQuote(leg)).toBeNull();
  });

  it("throws when any grid failed, even if another one had a fare (no partial range cached)", async () => {
    stubOpenData({ grids: [503, []] });
    await expect(sncfTariffQuote(leg)).rejects.toThrow(/unreachable/);
    stubOpenData({ grids: [[{ prix_minimum: 25, prix_maximum: 110 }], 503] });
    await expect(sncfTariffQuote(leg)).rejects.toThrow(/unreachable/);
  });

  it("throws when the open-data station list is down, though Navitia answers", async () => {
    stubOpenData({ stations: 503, grids: [[], []] });
    await expect(sncfTariffQuote(leg)).rejects.toThrow(/sncf-opendata unavailable/);
  });

  it("throws instead of caching « no fare » found among unfiltered stations", async () => {
    stubOpenData({ priced: 503, grids: [[], []] });
    await expect(sncfTariffQuote(leg)).rejects.toThrow(/sncf-opendata unavailable/);
  });

  it("does not open the breaker on one request when both open-data lists are down", async () => {
    stubOpenData({ stations: 503, priced: 503, grids: [[], []] });
    const quote = () =>
      cached({
        provider: "sncf-opendata",
        key: "tariff:test",
        ...apiCacheConfig.policies.tariffQuote,
        fetcher: async () => ({ quote: await sncfTariffQuote(leg) }),
      });
    await expect(quote()).rejects.toThrow(/sncf-opendata unavailable/);

    // Two inner failures (station list, priced-station list): the outer call adds none.
    stubOpenData({ grids: [[{ prix_minimum: 25 }], []] });
    expect((await quote()).data.quote?.amount).toBe(25);
  });
});

describe("timetable lookups tell « none » from « unavailable » (#153)", () => {
  const paris = { lat: 48.8443, lng: 2.3744 };
  const lyon = { lat: 45.7606, lng: 4.8593 };
  const station = (lat: number, lng: number, id: string) => ({ id, name: id, sncfId: id, coords: { lat, lng } });

  function stubApi(trains: () => Promise<Response>, flights: () => Promise<Response>) {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url.startsWith("/api/stations")) {
          const lat = Number(new URL(url, "http://x").searchParams.get("lat"));
          return json({ stations: [lat > 47 ? station(48.8448, 2.3735, "stop_area:SNCF:87686006") : station(45.7605, 4.8594, "stop_area:SNCF:87723197")] });
        }
        if (url.startsWith("/api/trains/search")) return trains();
        if (url.startsWith("/api/flights/search")) return flights();
        return json({}, 404);
      })
    );
  }
  afterEach(() => vi.unstubAllGlobals());

  it("maps 503 degraded to unavailable, an empty list to none", async () => {
    stubApi(
      () => json({ journeys: [], degraded: true }, 503),
      () => json({ flights: [] })
    );
    expect(await fetchTrainInfo(paris, lyon, "2026-12-10T08:00")).toEqual({ journeys: [], status: "unavailable" });

    const nice = { lat: 43.7, lng: 7.27 };
    expect(await fetchFlightInfo(paris, nice, "2026-12-10")).toEqual({ flights: [], status: "none" });
  });

  it("reports unavailable when the station lookup itself fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => json({ error: "Too many requests, try again later" }, 429))
    );
    expect(await fetchTrainInfo({ lat: 47.2, lng: -1.55 }, { lat: 43.6, lng: 1.45 }, "2026-12-10T08:00")).toEqual({
      journeys: [],
      status: "unavailable",
    });
  });

  it("reports unavailable when the static station list has no station near one end", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => json({ stations: [], total: 52, degraded: true }))
    );
    expect((await fetchTrainInfo({ lat: 43.48, lng: -1.47 }, { lat: 43.3, lng: -0.37 }, "2026-12-10T08:00")).status).toBe(
      "unavailable"
    );
  });

  it("maps a network failure to unavailable and results to ok", async () => {
    const journey = { departureAt: "2026-12-10T08:00:00", arrivalAt: "2026-12-10T10:00:00", transfers: 0, trains: [] };
    stubApi(
      () => json({ journeys: [journey] }),
      () => Promise.reject(new TypeError("Failed to fetch"))
    );
    const trains = await fetchTrainInfo(paris, lyon, "2026-12-10T08:00");
    expect(trains.status).toBe("ok");
    expect(trains.journeys).toHaveLength(1);
    expect((await fetchFlightInfo(paris, { lat: 43.7, lng: 7.27 })).status).toBe("unavailable");
  });
});

describe("legTimesNote", () => {
  const option = (mode: RouteOption["mode"]) => ({ mode }) as RouteOption;
  const journey = {} as TrainJourney;
  const flight = {} as FlightInfo;

  it("explains estimated train times", () => {
    expect(legTimesNote(option("train"), [], [], { trains: "unavailable" })).toMatch(/SNCF indisponibles.*horaires estimés/);
    expect(legTimesNote(option("train"), [], [], { trains: "none" })).toMatch(/Aucun train.*horaires estimés/);
  });

  it("explains estimated flight times", () => {
    expect(legTimesNote(option("plane"), [], [], { flights: "unavailable" })).toMatch(/vols indisponible.*horaires estimés/);
    expect(legTimesNote(option("plane"), [], [], { flights: "none" })).toMatch(/Aucun vol.*horaires estimés/);
  });

  it("stays silent with real times, while loading, or for road legs", () => {
    expect(legTimesNote(option("train"), [journey], [], { trains: "ok" })).toBeNull();
    expect(legTimesNote(option("plane"), [], [flight], { flights: "ok" })).toBeNull();
    expect(legTimesNote(option("train"), [], [], {})).toBeNull();
    expect(legTimesNote(option("train"), [], [], undefined)).toBeNull();
    expect(legTimesNote(option("car"), [], [], { trains: "unavailable" })).toBeNull();
  });
});
