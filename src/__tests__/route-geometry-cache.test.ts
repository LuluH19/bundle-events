import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.hoisted(() => {
  process.env.SNCF_API_KEY = "test-key";
});
vi.mock("server-only", () => ({}));
vi.mock("@/src/lib/posthog-logs", () => ({ logApiDegraded: vi.fn() }));
vi.mock("@/src/lib/supabase/server", () => ({
  getSupabaseAdmin: () => {
    throw new Error("not configured");
  },
}));

import { GET } from "@/src/app/api/trains/route-geometry/route";
import { resetApiCache } from "@/src/lib/api-cache";

const stop = (name: string, lat: string, lon: string) => ({ id: `stop_point:${name}`, name, stop_point: { coord: { lat, lon } } });

const journey = {
  duration: 7200,
  nb_transfers: 0,
  sections: [
    {
      type: "public_transport",
      duration: 7200,
      from: stop("Paris Gare de Lyon", "48.8443", "2.3743"),
      to: stop("Lyon Part Dieu", "45.7606", "4.8596"),
      display_informations: { commercial_mode: "TGV INOUI", physical_mode: "Train grande vitesse", headsign: "6607" },
    },
  ],
};

/** `rail` answers OpenRailRouting, `journeys` answers SNCF. */
function stubProviders(rail: () => Response, journeys: () => Response = () => Response.json({ journeys: [journey] })) {
  const fetchMock = vi.fn(async (input: string | URL | Request) =>
    String(input).includes("api.sncf.com") ? journeys() : rail()
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const railOk = () =>
  Response.json({ paths: [{ points: { coordinates: [[2.3743, 48.8443], [4, 47], [4.8596, 45.7606]] } }] });
const railDown = () => new Response("down", { status: 503 });

const geometry = () =>
  GET(new NextRequest("http://localhost/api/trains/route-geometry?from=stop_area:SNCF:87686006&to=stop_area:SNCF:87723197"));

describe("/api/trains/route-geometry cache headers", () => {
  beforeEach(() => {
    resetApiCache();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("lets the CDN keep a complete rail line", async () => {
    stubProviders(railOk);
    const res = await geometry();
    expect((await res.json()).precise).toBe(true);
    expect(res.headers.get("Cache-Control")).toContain("s-maxage=86400");
  });

  it("never caches an approximate line, and recovers once the rail router is back", async () => {
    stubProviders(railDown);
    const down = await geometry();
    const body = await down.json();
    expect(body.precise).toBe(false);
    expect(body.sections).toHaveLength(1);
    expect(down.headers.get("Cache-Control")).toBe("no-store");

    stubProviders(railOk);
    const back = await geometry();
    expect((await back.json()).precise).toBe(true);
    expect(back.headers.get("Cache-Control")).toContain("s-maxage=86400");
  });

  it("never caches an empty geometry", async () => {
    stubProviders(railOk, () => Response.json({ journeys: [] }));
    const res = await geometry();
    expect((await res.json()).sections).toEqual([]);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("never caches the fallback sent when SNCF fails", async () => {
    stubProviders(railOk, () => new Response("down", { status: 500 }));
    const res = await geometry();
    expect((await res.json()).sections).toEqual([]);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});
