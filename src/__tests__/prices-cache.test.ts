import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import type { PriceQuote } from "@/src/types";

vi.mock("server-only", () => ({}));
vi.mock("@/src/lib/posthog-logs", () => ({ logApiDegraded: vi.fn() }));
vi.mock("@/src/lib/supabase/server", () => ({
  getSupabaseAdmin: () => {
    throw new Error("not configured");
  },
}));

const { sncfTariffQuote, trainlineQuote, flixbusQuote, fetchFuelPrices } = vi.hoisted(() => ({
  sncfTariffQuote: vi.fn(),
  trainlineQuote: vi.fn(),
  flixbusQuote: vi.fn(),
  fetchFuelPrices: vi.fn(),
}));
vi.mock("@/src/adapters/prices", () => ({ sncfTariffQuote, trainlineQuote, flixbusQuote, fetchFuelPrices }));

import { GET as trainPrice } from "@/src/app/api/prices/train/route";
import { GET as busPrice } from "@/src/app/api/prices/bus/route";
import { GET as fuelPrice } from "@/src/app/api/prices/fuel/route";
import { resetApiCache } from "@/src/lib/api-cache";
import { resetRateLimits } from "@/src/lib/rate-limit";
import { apiCacheConfig, pricesConfig } from "@/src/config";

const leg = (datetime = "2026-12-10T08:00") =>
  new URLSearchParams({
    fromName: "Paris",
    fromLat: "48.8443",
    fromLng: "2.3744",
    toName: "Lyon",
    toLat: "45.7606",
    toLng: "4.8593",
    datetime,
  });

const get = (path: string, params?: URLSearchParams) =>
  new NextRequest(`http://localhost/api/prices/${path}${params ? `?${params}` : ""}`);

const fare: PriceQuote = { amount: 39, max: 120, source: "tariff", provider: "SNCF" };
const ride: PriceQuote = { amount: 15, source: "live", provider: "FlixBus" };

describe("price routes on the shared API cache (#153)", () => {
  beforeEach(() => {
    resetApiCache();
    resetRateLimits();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T10:00:00Z"));
    for (const fn of [sncfTariffQuote, trainlineQuote, flixbusQuote, fetchFuelPrices]) fn.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  describe("/api/prices/train", () => {
    it("calls the SNCF grids once per pair of ends, whatever the date", async () => {
      sncfTariffQuote.mockResolvedValue(fare);
      const first = await trainPrice(get("train", leg()));
      expect(first.headers.get("X-Data-Source")).toBe("sncf-tariffs");
      expect(first.headers.get("X-Cache")).toBe("miss");
      expect((await first.json()).quote).toEqual(fare);

      const otherDay = await trainPrice(get("train", leg("2027-01-15T18:00")));
      expect(otherDay.headers.get("X-Cache")).toBe("hit");
      expect((await otherDay.json()).quote).toEqual(fare);
      expect(sncfTariffQuote).toHaveBeenCalledTimes(1);
    });

    it("shares one entry between the outbound and the return leg", async () => {
      sncfTariffQuote.mockResolvedValue(fare);
      await trainPrice(get("train", leg()));
      const back = new URLSearchParams({
        fromName: "Lyon",
        fromLat: "45.7606",
        fromLng: "4.8593",
        toName: "Paris",
        toLat: "48.8443",
        toLng: "2.3744",
        datetime: "2026-12-12T18:00",
      });
      expect((await trainPrice(get("train", back))).headers.get("X-Cache")).toBe("hit");
      expect(sncfTariffQuote).toHaveBeenCalledTimes(1);
    });

    it("caches « no fare » instead of asking again", async () => {
      sncfTariffQuote.mockResolvedValue(null);
      const res = await trainPrice(get("train", leg()));
      expect(res.headers.get("X-Data-Source")).toBe("none");
      expect((await res.json()).quote).toBeNull();
      await trainPrice(get("train", leg()));
      expect(sncfTariffQuote).toHaveBeenCalledTimes(1);
    });

    it("serves the stale fare when the grids fail after expiry", async () => {
      sncfTariffQuote.mockResolvedValueOnce(fare);
      await trainPrice(get("train", leg()));
      vi.advanceTimersByTime(apiCacheConfig.policies.tariffQuote.ttlMs + 1);

      sncfTariffQuote.mockRejectedValue(new Error("SNCF fare grids unreachable"));
      const res = await trainPrice(get("train", leg()));
      expect(res.headers.get("X-Cache")).toBe("stale");
      expect((await res.json()).quote).toEqual(fare);
    });

    it("answers quote: null (client estimate) when the grids fail with nothing cached", async () => {
      sncfTariffQuote.mockRejectedValue(new Error("SNCF fare grids unreachable"));
      const res = await trainPrice(get("train", leg()));
      expect(res.status).toBe(200);
      expect(res.headers.get("X-Data-Source")).toBe("none");
      expect((await res.json()).quote).toBeNull();
    });

    it("never calls Trainline unless live prices are enabled", async () => {
      expect(pricesConfig.trainlineLivePrices).toBe(false);
      sncfTariffQuote.mockResolvedValue(fare);
      await trainPrice(get("train", leg()));
      expect(trainlineQuote).not.toHaveBeenCalled();
    });

    it("rejects an incomplete leg", async () => {
      const res = await trainPrice(get("train", new URLSearchParams({ fromName: "Paris" })));
      expect(res.status).toBe(400);
    });
  });

  describe("/api/prices/bus", () => {
    it("caches the FlixBus fare per leg and departure hour", async () => {
      flixbusQuote.mockResolvedValue(ride);
      const first = await busPrice(get("bus", leg()));
      expect(first.headers.get("X-Data-Source")).toBe("flixbus");
      expect(first.headers.get("X-Cache")).toBe("miss");
      const again = await busPrice(get("bus", leg("2026-12-10T08:45")));
      expect(again.headers.get("X-Cache")).toBe("hit");
      expect(flixbusQuote).toHaveBeenCalledTimes(1);

      await busPrice(get("bus", leg("2026-12-10T11:00")));
      expect(flixbusQuote).toHaveBeenCalledTimes(2);
    });

    it("caches « no ride », and answers quote: null when FlixBus is down", async () => {
      flixbusQuote.mockResolvedValue(null);
      const none = await busPrice(get("bus", leg()));
      expect(none.headers.get("X-Data-Source")).toBe("none");
      expect(none.headers.get("X-Cache")).toBe("miss");

      flixbusQuote.mockRejectedValue(new Error("FlixBus: HTTP 503"));
      const down = await busPrice(get("bus", leg("2026-12-11T08:00")));
      expect((await down.json()).quote).toBeNull();
      expect(down.headers.get("X-Cache")).toBeNull();
    });
  });

  describe("/api/prices/fuel", () => {
    it("caches the national average and falls back to the fixed price", async () => {
      fetchFuelPrices.mockResolvedValue({ gazole: 1.7, sp95: 1.9, e10: 1.8 });
      const first = await fuelPrice(get("fuel"));
      expect(first.headers.get("X-Cache")).toBe("miss");
      expect((await first.json()).pricePerLitre).toBeCloseTo(1.8);
      expect((await fuelPrice(get("fuel"))).headers.get("X-Cache")).toBe("hit");
      expect(fetchFuelPrices).toHaveBeenCalledTimes(1);

      resetApiCache();
      fetchFuelPrices.mockRejectedValue(new Error("prix-carburants: HTTP 500"));
      const body = await (await fuelPrice(get("fuel"))).json();
      expect(body).toEqual({ pricePerLitre: pricesConfig.fallbackFuelPrice, source: "fallback" });
    });
  });

  it("answers 429 once one client exceeds the per-IP budget", async () => {
    fetchFuelPrices.mockResolvedValue({ gazole: 1.7, sp95: 1.9, e10: 1.8 });
    const { max } = apiCacheConfig.perIp;
    const from = (ip: string) => new NextRequest("http://localhost/api/prices/fuel", { headers: { "x-forwarded-for": ip } });
    for (let i = 0; i < max; i++) expect((await fuelPrice(from("1.2.3.4"))).status).toBe(200);
    const blocked = await fuelPrice(from("1.2.3.4"));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBe("60");
    expect((await fuelPrice(from("5.6.7.8"))).status).toBe(200);
  });
});
