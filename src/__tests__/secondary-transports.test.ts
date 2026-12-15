import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { computeOptions } from "@/src/services/travel";
import { bookableSpans } from "@/src/utils/algorithms/price";
import { getBookingLinks } from "@/src/utils/booking";
import { isShortHaulFlightBanned } from "@/src/utils/algorithms/routing";
import { getLegTiming } from "@/src/utils/algorithms/timed-segments";
import { validateBundleData } from "@/src/utils/bundle-validation";
import { modeSummary } from "@/src/utils/trip";
import { resetApiCache } from "@/src/lib/api-cache";
import { GET } from "@/src/app/api/transit/route";

vi.mock("server-only", () => ({}));
vi.mock("@/src/config/sncf", () => ({ sncfConfig: { baseUrl: "https://sncf.test", apiKey: "test", timeoutMs: 4000, transitTimeoutMs: 2000 } }));
vi.mock("@/src/config/mapbox", () => ({ mapboxConfig: { token: "" } }));
vi.mock("@/src/lib/supabase/server", () => ({ getSupabaseAdmin: () => { throw Error("offline"); } }));
vi.mock("@/src/lib/posthog-logs", () => ({ logApiDegraded: vi.fn() }));

const lille = { name: "Lille Flandres", coords: { lat: 50.636, lng: 3.07 } };
const nord = { name: "Gare du Nord", coords: { lat: 48.8809, lng: 2.3553 } };
const arena = { name: "Accor Arena Bercy", coords: { lat: 48.8388, lng: 2.3786 } };
const lyon = { name: "Gare de Lyon", coords: { lat: 48.844, lng: 2.374 } };
const bercy = { name: "Bercy", coords: { lat: 48.84, lng: 2.38 } };
const query = "fromLat=48.8809&fromLng=2.3553&toLat=48.8388&toLng=2.3786";
const request = (params = query) => new NextRequest("http://localhost/api/transit?" + params);
const lngLat = (p: typeof nord) => [p.coords.lng, p.coords.lat];
function section(from: typeof nord, to: typeof nord, duration: number, mode?: string, label?: string) {
  return {
    type: mode ? "public_transport" : "street_network",
    mode: mode ? undefined : "walking",
    duration, from, to,
    display_informations: mode ? { commercial_mode: mode, label } : undefined,
    geojson: { type: "LineString", coordinates: [lngLat(from), lngLat(to)] },
  };
}

const sections = [
  section(nord, lyon, 480, "RER", "D"),
  { type: "transfer", from: lyon, to: lyon, duration: 120 },
  { type: "waiting", duration: 60 },
  section(lyon, bercy, 60, "Métro", "14"),
  section(bercy, arena, 240),
];

afterEach(() => {
  vi.unstubAllGlobals();
  resetApiCache();
});

describe("accès urbain SNCF", () => {
  it("valide les coordonnées avant tout appel et garde les erreurs fournisseur hors du cache", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response("offline", { status: 500 }))
      .mockResolvedValueOnce(Response.json({ journeys: [{ sections }] }));
    vi.stubGlobal("fetch", fetch);
    for (const invalid of ["", "NaN", "91"]) {
      expect((await GET(request(query.replace("48.8809", invalid)))).status).toBe(400);
    }
    expect(fetch).not.toHaveBeenCalled();
    expect((await GET(request())).status).toBe(503);
    expect((await GET(request())).headers.get("X-Cache")).toBe("miss");
    expect((await GET(request())).headers.get("X-Cache")).toBe("hit");
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(new URL(fetch.mock.calls[1][0]).searchParams.get("from")).toBe("2.3553;48.8809");
    expect(fetch.mock.calls[1][1].signal).toBeInstanceOf(AbortSignal);
  });

  it.each([["Tramway", "T3a", "train"], ["Bus", "63", "bus"], ["Transilien", "H", "train"]])(
    "conserve une ligne %s, ignore marche seule, TGV et données incomplètes",
    async (mode, line, expectedMode) => {
      vi.stubGlobal("fetch", async () => Response.json({ journeys: [
        { sections: [section(nord, arena, 240)] },
        { sections: [section(nord, arena, 300, "TGV", "001")] },
        { sections: [{ type: "public_transport", duration: 20 }] },
        { sections: [section(nord, arena, 900, mode, line)] },
      ] }));
      const { segments } = await (await GET(request())).json();
      expect(segments).toMatchObject([{ access: true, mode: expectedMode, label: expect.stringContaining(line), durationMinutes: 15 }]);
    }
  );
});

function network(transit = true) {
  vi.stubGlobal("fetch", async (input: string) => {
    const url = new URL(input, "http://localhost");
    const q = url.searchParams;
    if (url.pathname === "/api/stations") {
      const station = Number(q.get("lat")) > 50 ? lille : nord;
      return Response.json({ stations: [{ ...station, id: station.name, sncfId: station.name }] });
    }
    if (url.pathname === "/api/trains/route-geometry") {
      return Response.json({ sections: [{ mode: "train", label: "TGV", durationMinutes: 60,
        coordinates: [[50.636, 3.07], [48.8809, 2.3553]] }] });
    }
    if (url.pathname === "/api/trains/search") {
      return Response.json({ journeys: [{ trains: ["Métro", "RER", "Tramway", "Bus", "Transilien"].map(type => ({
        type, departureTime: "2026-12-15T10:00:00", arrivalTime: "2026-12-15T10:35:00",
      })) }] });
    }
    if (url.pathname === "/api/buses/search") {
      return Response.json({ connection: { operator: "FlixBus", from: lille, to: nord, durationMinutes: 190 } });
    }
    if (url.pathname === "/api/transit") return GET(new NextRequest(url));
    if (url.hostname === "sncf.test") {
      const from = q.get("from")!.split(";").map(Number);
      const to = q.get("to")!.split(";").map(Number);
      const isNord = from[1] === nord.coords.lat;
      const rides = isNord ? sections : [section(
        { name: "Origine", coords: { lat: from[1], lng: from[0] } },
        { name: "Destination", coords: { lat: to[1], lng: to[0] } }, 1800, "Bus", "91")];
      return Response.json({ journeys: transit ? [{ sections: rides }] : [] });
    }
    if (url.hostname === "router.project-osrm.org") {
      const coordinates = url.pathname.split("/").at(-1)!.split(";").map(pair => pair.split(",").map(Number));
      const same = String(coordinates[0]) === String(coordinates[1]);
      return Response.json({ code: "Ok", routes: [{ distance: same ? 0 : 6000, duration: same ? 0 : 2400, geometry: { coordinates } }] });
    }
    return new Response(null, { status: 404 });
  });
}

describe("trajets avec correspondances locales", () => {
  it("Lille → Accor Arena Bercy conserve le TGV, le RER D, le métro 14 et la marche finale", async () => {
    network();
    const options = await computeOptions(lille, arena);
    const option = options.find(o => o.mode === "train" && o.route.segments.some(s => s.label === "Métro 14"))!;
    expect(option).toBeDefined();
    expect(modeSummary(option)).toMatch(/Train.*RER.*Métro/);
    const legs = option.route.segments;
    expect(legs.filter(s => s.mode !== "walking").map(s => s.label)).toEqual(["TGV", "RER D", "Métro 14"]);
    expect(legs.find(s => s.label === "Métro 14")?.coordinates).toEqual([[48.844, 2.374], [48.84, 2.38]]);
    expect(legs.at(-1)?.to.name).toBe(arena.name);
    expect(option.durationMin).toBe(76);
    expect(bookableSpans(option)).toMatchObject([{ mode: "train", to: { name: nord.name } }]);
    expect(validateBundleData(JSON.parse(JSON.stringify({ outboundOption: option }))).ok).toBe(true);
    const departureAt = "2026-12-15T18:00:00", arrivalAt = "2026-12-15T19:00:00";
    const timing = getLegTiming({ option, journey: { departureAt, arrivalAt, transfers: 0, trains: [{
      name: "TGV", number: "7050", departureTime: departureAt, arrivalTime: arrivalAt,
      departureStation: lille.name, arrivalStation: nord.name,
    }] } });
    expect(timing.segments.map(s => s.label)).toContain("Métro 14");
    expect(timing.arrivalTime).toBe("2026-12-15T19:16:00");
    expect(await isShortHaulFlightBanned(lille, arena)).toBe(false);
  });

  it("dessert aussi les cars et aéroports sans vendre un bus urbain sur FlixBus ni ajouter 15 min", async () => {
    network();
    const options = await computeOptions(lille, arena);
    const bus = options.find(o => o.mode === "bus" && o.route.segments.some(s => s.label === "RER D"))!;
    expect(bus.durationMin).toBe(206);
    expect(getLegTiming({ option: bus, date: "2026-12-15", arriveBy: "19:00" }).arrivalTime).toBe("2026-12-15T19:00:00");
    const plane = options.find(o => o.mode === "plane" && o.route.segments.some(s => s.label === "Bus 91"))!;
    expect(plane.route.segments.map(s => s.mode)).toEqual(["bus", "plane", "bus"]);
    expect(getBookingLinks(plane, null, null, "2026-12-15").map(l => l.mode)).toEqual(["plane"]);
    expect(bookableSpans(plane).map(s => s.mode)).toEqual(["plane"]);
  });

  it("garde les accès marche/voiture et les anciens snapshots quand aucun réseau local ne répond", async () => {
    network(false);
    const options = await computeOptions(lille, arena);
    const trains = options.filter(o => o.mode === "train");
    expect(trains.map(o => o.route.segments.at(-1)?.mode)).toEqual(expect.arrayContaining(["walking", "car"]));
    expect(trains.some(o => o.route.segments.some(s => s.mode === "bus"))).toBe(false);
    expect(validateBundleData({ outboundOption: trains[0] }).ok).toBe(true);
  });
});
