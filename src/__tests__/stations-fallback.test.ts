import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));
vi.mock("@/src/lib/posthog-logs", () => ({ logApiDegraded: vi.fn() }));
vi.mock("@/src/lib/supabase/server", () => ({
  getSupabaseAdmin: () => {
    throw new Error("not configured");
  },
}));
vi.mock("@/src/config/sncf", () => ({ sncfConfig: { apiKey: "test-key", baseUrl: "https://api.sncf.test/v1" } }));

const { getSncfStationsCached } = vi.hoisted(() => ({ getSncfStationsCached: vi.fn() }));
vi.mock("@/src/lib/sncf-stations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/src/lib/sncf-stations")>()),
  getSncfStationsCached,
}));

import { GET } from "@/src/app/api/stations/route";
import { resetRateLimits } from "@/src/lib/rate-limit";
import { FALLBACK_STATIONS } from "@/src/utils/constants/fallback-stations";

const nearLyon = () => GET(new NextRequest("http://localhost/api/stations?lat=45.76&lng=4.86&radius=20"));

describe("/api/stations fallback (#153)", () => {
  beforeEach(() => {
    resetRateLimits();
    getSncfStationsCached.mockReset();
  });

  it("answers from SNCF when it is reachable", async () => {
    const station = { id: "stop_area:SNCF:1", name: "Test", sncfId: "stop_area:SNCF:1", coords: { lat: 45.76, lng: 4.86 } };
    getSncfStationsCached.mockResolvedValue({ data: [station], status: "hit" });
    const res = await nearLyon();
    expect(res.headers.get("X-Data-Source")).toBe("sncf");
    expect(res.headers.get("X-Cache")).toBe("hit");
    const body = await res.json();
    expect(body.degraded).toBe(false);
    expect(body.stations.map((s: { id: string }) => s.id)).toEqual(["stop_area:SNCF:1"]);
  });

  it("keeps the train option alive with the static main-station list when SNCF fails", async () => {
    getSncfStationsCached.mockRejectedValue(new Error("sncf unavailable (error)"));
    const res = await nearLyon();
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Data-Source")).toBe("static");
    const body = await res.json();
    expect(body.degraded).toBe(true);
    const names = body.stations.map((s: { name: string }) => s.name);
    expect(names).toContain("Lyon Part Dieu");
    expect(names).toContain("Lyon Perrache");
  });

  it("lists main stations with ids the SNCF API accepts and coordinates in France", () => {
    expect(FALLBACK_STATIONS.length).toBeGreaterThanOrEqual(50);
    expect(new Set(FALLBACK_STATIONS.map((s) => s.sncfId)).size).toBe(FALLBACK_STATIONS.length);
    for (const s of FALLBACK_STATIONS) {
      // Navitia rejects the old `stop_area:SNCF:<uic>` form since late 2026.
      expect(s.sncfId).toMatch(/^stop_area:(SNC:FR::LM[UO]:[0-9a-f-]{36}:|IDFM:\d+)$/);
      expect(s.coords.lat).toBeGreaterThan(41);
      expect(s.coords.lat).toBeLessThan(51.5);
      expect(s.coords.lng).toBeGreaterThan(-5.5);
      expect(s.coords.lng).toBeLessThan(10);
    }
  });
});
