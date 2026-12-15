import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as transit } from "@/src/app/api/transit/route";
import { GET as trains } from "@/src/app/api/trains/search/route";
import { resetApiCache } from "@/src/lib/api-cache";
import { isShortHaulFlightBanned } from "@/src/utils/algorithms/routing";

vi.mock("server-only", () => ({}));
vi.mock("@/src/config/sncf", () => ({ sncfConfig: { baseUrl: "https://sncf.test", apiKey: "test", timeoutMs: 4000, transitTimeoutMs: 2000 } }));
vi.mock("@/src/lib/posthog-logs", () => ({ logApiDegraded: vi.fn() }));
vi.mock("@/src/lib/supabase/server", () => ({ getSupabaseAdmin: () => { throw Error("offline"); } }));

const query = new NextRequest("http://localhost/api/transit?fromLat=48.8809&fromLng=2.3553&toLat=48.8388&toLng=2.3786");

afterEach(() => {
  vi.unstubAllGlobals();
  resetApiCache();
});

it("une panne des accès urbains ne désactive ni les horaires ni l'interdiction des vols courts", async () => {
  const request = vi.fn(async (input: string) => {
    const url = new URL(input, "http://localhost");
    if (url.pathname === "/api/trains/search") return trains(new NextRequest(url));
    if (url.pathname === "/api/stations") {
      const id = url.searchParams.get("lat");
      return Response.json({ stations: [{ id, sncfId: `stop_area:SNCF:${id}` }] });
    }
    if (url.searchParams.get("from")?.includes(";")) return new Response(null, { status: 503 });
    return Response.json({ journeys: [{
      duration: 7200, departure_date_time: "20261214T080000", arrival_date_time: "20261214T100000",
      sections: [{
        type: "public_transport", display_informations: { commercial_mode: "TGV" },
        departure_date_time: "20261214T080000", arrival_date_time: "20261214T100000",
      }],
    }] });
  });
  vi.stubGlobal("fetch", request);
  for (let i = 0; i < 4; i++) expect((await transit(query)).status).toBe(503);
  expect(request).toHaveBeenCalledTimes(3);
  const paris = { name: "Paris", coords: { lat: 48.8566, lng: 2.3522 } };
  const lyon = { name: "Lyon", coords: { lat: 45.7578, lng: 4.832 } };
  expect(await isShortHaulFlightBanned(paris, lyon)).toBe(true);
  const response = await trains(new NextRequest("http://localhost/api/trains/search?from=stop_area:SNCF:1&to=stop_area:SNCF:2&datetime=2026-12-14T08:00"));
  expect((await response.json()).journeys[0].trains[0].name).toBe("TGV");
});

it("mémorise une absence de desserte confirmée", async () => {
  const request = vi.fn(async () => Response.json({ error: { id: "no_solution" } }, { status: 404 }));
  vi.stubGlobal("fetch", request);
  expect((await transit(query)).headers.get("X-Cache")).toBe("miss");
  expect((await transit(query)).headers.get("X-Cache")).toBe("hit");
  expect(request).toHaveBeenCalledTimes(1);
});

it.each(["no_solution", "from_to_equals", "no_origin", "no_destination"])("accepte une réponse 200 sans trajet (%s)", async id => {
  vi.stubGlobal("fetch", async () => Response.json({ error: { id } }));
  const response = await transit(query);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ segments: [] });
});

it("ignore les accès de moins de 500 m sans interroger SNCF", async () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  const close = new NextRequest("http://localhost/api/transit?fromLat=48.88&fromLng=2.35&toLat=48.88&toLng=2.35");
  expect(await (await transit(close)).json()).toEqual({ segments: [] });
  expect(request).not.toHaveBeenCalled();
});
