import type { BusConnection, LatLng, RouteResult, RouteSegment, TransportMode, DynamicStation } from "@/src/types";
import { pickStationPair } from "@/src/utils/algorithms/stations";
import { airports } from "@/src/utils/constants/airports";
import { busStations } from "@/src/utils/constants/bus-stations";
import {
  haversineDistance,
  interpolateGreatCircle,
  estimateFlightDuration,
} from "./geodesic";
import { openRailwayRoutingConfig } from "@/src/config";
import { fetchRoadRoute } from "@/src/services/road-routing";
import { mergeSegments, countTransports } from "./segments";
import { removeEmptySegments } from "@/src/utils/algorithms/empty-segments";

export interface StationLookup {
  stations: DynamicStation[];
  /** `false` when `/api/stations` could not answer (error status, 429, network). */
  ok: boolean;
  /** Static main-station list served while SNCF is down (or `ok: false`). */
  degraded: boolean;
}

const stationCache = new Map<string, Promise<StationLookup>>();

/**
 * Stations near a point, memoised for the session. Concurrent callers (every train and
 * plane option of a search) share one request; a failed or degraded answer (static
 * main-station list) is dropped once settled, so the next search asks SNCF again.
 */
export function lookupNearbyStations(point: LatLng, radiusKm: number = 80): Promise<StationLookup> {
  const cacheKey = `${point.lat.toFixed(2)},${point.lng.toFixed(2)},${radiusKm}`;
  const known = stationCache.get(cacheKey);
  if (known) return known;

  const pending = (async (): Promise<StationLookup> => {
    try {
      const res = await fetch(`/api/stations?lat=${point.lat}&lng=${point.lng}&radius=${radiusKm}`);
      if (!res.ok) return { stations: [], ok: false, degraded: true };
      const data = await res.json();
      return { stations: (data.stations || []) as DynamicStation[], ok: true, degraded: !!data.degraded };
    } catch {
      return { stations: [], ok: false, degraded: true };
    }
  })();
  stationCache.set(cacheKey, pending);
  void pending.then((r) => {
    if (!r.ok || r.degraded) stationCache.delete(cacheKey);
  });
  return pending;
}

export async function fetchNearbyStations(point: LatLng, radiusKm: number = 80): Promise<DynamicStation[]> {
  return (await lookupNearbyStations(point, radiusKm)).stations;
}

function findNearestSorted<T extends { coords: LatLng; id: string }>(point: LatLng, items: T[], count: number = 3): T[] {
  return [...items]
    .map((item) => ({ item, dist: haversineDistance(point, item.coords) }))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, count)
    .map((x) => x.item);
}

async function fetchRoadSegment(
  from: { name: string; coords: LatLng },
  to: { name: string; coords: LatLng },
  mode: "car" | "bus" | "walking"
): Promise<RouteSegment> {
  const road = await fetchRoadRoute([from.coords, to.coords], mode === "walking" ? "walking" : "car");
  return { from, to, mode, ...road };
}

function planeSegment(
  from: { name: string; coords: LatLng },
  to: { name: string; coords: LatLng }
): RouteSegment {
  const distanceKm = haversineDistance(from.coords, to.coords);
  const coordinates = interpolateGreatCircle(from.coords, to.coords);
  const durationMinutes = estimateFlightDuration(distanceKm);
  return { from, to, mode: "plane", coordinates, distanceKm, durationMinutes };
}

async function fetchOpenRailRoutingSegment(
  from: { name: string; coords: LatLng },
  to: { name: string; coords: LatLng }
): Promise<RouteSegment> {
  const url = `${openRailwayRoutingConfig.routingBaseUrl}/route?point=${from.coords.lat},${from.coords.lng}&point=${to.coords.lat},${to.coords.lng}&profile=all_tracks&points_encoded=false`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("OpenRailRouting error");
  const data = await res.json();
  if (!data.paths?.length || !data.paths[0].points?.coordinates) throw new Error("OpenRailRouting no route");

  const route = data.paths[0];
  const coordinates: [number, number][] = route.points.coordinates.map(
    ([lng, lat]: [number, number]) => [lat, lng]
  );

  const distanceKm = route.distance / 1000;
  const durationMinutes = route.time / 60000;

  return { from, to, mode: "train", coordinates, distanceKm, durationMinutes };
}

async function trainSegments(
  from: { name: string; coords: LatLng; sncfId?: string },
  to: { name: string; coords: LatLng; sncfId?: string }
): Promise<RouteSegment[]> {
  if (from.sncfId && to.sncfId) {
    try {
      const res = await fetch(`/api/trains/route-geometry?${new URLSearchParams({ from: from.sncfId, to: to.sncfId })}`);
      if (res.ok) {
        const data = await res.json();
        if (data.sections && data.sections.length > 0) {
          return data.sections.map((sect: { fromName?: string; toName?: string; mode: string; coordinates: [number, number][]; color?: string; label?: string; durationMinutes?: number }) => {
            let distanceKm = 0;
            for (let i = 1; i < sect.coordinates.length; i++) {
              distanceKm += haversineDistance(
                { lat: sect.coordinates[i - 1][0], lng: sect.coordinates[i - 1][1] },
                { lat: sect.coordinates[i][0], lng: sect.coordinates[i][1] }
              );
            }
            const speed = sect.mode === "walking" ? 5 : 120;
            const durationMinutes = sect.durationMinutes ?? (distanceKm / speed) * 60;
            return {
              from: { name: sect.fromName || from.name, coords: sect.coordinates[0] ? { lat: sect.coordinates[0][0], lng: sect.coordinates[0][1] } : from.coords },
              to: { name: sect.toName || to.name, coords: sect.coordinates[sect.coordinates.length - 1] ? { lat: sect.coordinates[sect.coordinates.length - 1][0], lng: sect.coordinates[sect.coordinates.length - 1][1] } : to.coords },
              mode: sect.mode as TransportMode,
              coordinates: sect.coordinates,
              distanceKm,
              durationMinutes,
              color: sect.color,
              label: sect.label,
            };
          });
        }
        if (data.coordinates?.length > 5) {
          let distanceKm = 0;
          for (let i = 1; i < data.coordinates.length; i++) {
            distanceKm += haversineDistance(
              { lat: data.coordinates[i - 1][0], lng: data.coordinates[i - 1][1] },
              { lat: data.coordinates[i][0], lng: data.coordinates[i][1] }
            );
          }
          const durationMinutes = (distanceKm / 200) * 60;
          return [{ from, to, mode: "train", coordinates: data.coordinates, distanceKm, durationMinutes }];
        }
      }
    } catch { /* fallback */ }
  }

  try {
    return [await fetchOpenRailRoutingSegment(from, to)];
  } catch {
    const road = await fetchRoadSegment(from, to, "car");
    const durationMinutes = (road.distanceKm / 200) * 60;
    return [{ ...road, mode: "train", durationMinutes }];
  }
}

async function busLongSegment(
  from: { name: string; coords: LatLng },
  to: { name: string; coords: LatLng }
): Promise<RouteSegment> {
  const road = await fetchRoadSegment(from, to, "car");
  const durationMinutes = (road.distanceKm / 55) * 60;
  return { from, to, mode: "bus", coordinates: road.coordinates, distanceKm: road.distanceKm, durationMinutes };
}

type AccessHub = "station" | "airport" | "busStop";

const ACCESS_LABELS: Record<AccessHub, { to: string; from: string }> = {
  station: { to: "Accès à la gare", from: "Depuis la gare" },
  airport: { to: "Accès à l'aéroport", from: "Depuis l'aéroport" },
  busStop: { to: "Accès à l'arrêt de bus", from: "Depuis l'arrêt de bus" },
};

async function accessSegment(
  from: { name: string; coords: LatLng },
  to: { name: string; coords: LatLng },
  allowedAccessModes: TransportMode[],
  hub: AccessHub,
  direction: "to" | "from"
): Promise<RouteSegment> {
  const dist = haversineDistance(from.coords, to.coords);
  const viable = allowedAccessModes.filter((m) => !(m === "walking" && dist > 8));

  const labelled = (seg: RouteSegment): RouteSegment => ({ ...seg, label: ACCESS_LABELS[hub][direction], access: true });

  if (viable.length === 0) {
    return labelled(await fetchRoadSegment(from, to, (allowedAccessModes[0] === "train" ? "car" : allowedAccessModes[0]) as "walking" | "car" || "walking"));
  }

  const results = await Promise.all(
    viable.map(async (m) => {
      if (m === "train") {
        const seg = await fetchRoadSegment(from, to, "car").catch(() => null);
        if (seg) return { ...seg, mode: "car", durationMinutes: seg.durationMinutes * 0.8 } as RouteSegment;
      }
      if (m === "bus") {
        const seg = await fetchRoadSegment(from, to, "car").catch(() => null);
        if (seg) return { ...seg, mode: "bus", durationMinutes: seg.durationMinutes * 1.5 } as RouteSegment;
      }
      return fetchRoadSegment(from, to, m as "car" | "walking").catch(() => null);
    })
  );
  const valid = results.filter(Boolean) as RouteSegment[];

  if (valid.length === 0) {
    const fallback = await fetchRoadSegment(from, to, "walking").catch(() => null);
    return labelled(fallback || ({ from, to, mode: "walking", coordinates: [[from.coords.lat, from.coords.lng], [to.coords.lat, to.coords.lng]], distanceKm: 0, durationMinutes: 0 } as RouteSegment));
  }

  return labelled(valid.reduce((a, seg) => (seg.durationMinutes < a.durationMinutes ? seg : a)));
}

function extractAccessModes(modes: TransportMode[]): TransportMode[] {
  const access: TransportMode[] = [];
  if (modes.includes("walking")) access.push("walking");
  if (modes.includes("car")) access.push("car");
  if (modes.includes("bus")) access.push("bus");
  if (modes.includes("train")) access.push("train");
  if (access.length === 0) return ["walking", "car", "bus", "train"];
  return access;
}

function buildResult(rawSegments: RouteSegment[]): RouteResult {
  const segments = mergeSegments(removeEmptySegments(rawSegments));
  const count = countTransports(segments);
  return {
    segments,
    transports: count.total,
    transportsByMode: count.byMode,
    totalDistanceKm: segments.reduce((s, seg) => s + seg.distanceKm, 0),
    totalDurationMinutes: segments.reduce((s, seg) => s + seg.durationMinutes, 0),
    isMultimodal: new Set(segments.map((s) => s.mode)).size > 1,
  };
}

export async function computeDirectRoute(
  from: { name: string; coords: LatLng },
  to: { name: string; coords: LatLng },
  mode: "car" | "walking"
): Promise<RouteResult> {
  return buildResult([await fetchRoadSegment(from, to, mode)]);
}

async function fetchBusConnection(from: LatLng, to: LatLng): Promise<BusConnection | null> {
  const params = new URLSearchParams({
    fromLat: String(from.lat),
    fromLng: String(from.lng),
    toLat: String(to.lat),
    toLng: String(to.lng),
  });
  try {
    const res = await fetch(`/api/buses/search?${params}`);
    if (!res.ok) return null;
    const data: { connection?: BusConnection | null } = await res.json();
    return data.connection ?? null;
  } catch {
    return null;
  }
}

async function timetableBusRoute(
  from: { name: string; coords: LatLng },
  to: { name: string; coords: LatLng },
  accessModes: TransportMode[]
): Promise<RouteResult | null> {
  const connection = await fetchBusConnection(from.coords, to.coords);
  if (!connection) return null;
  const straight: RouteSegment = {
    from: connection.from,
    to: connection.to,
    mode: "bus",
    coordinates: [
      [connection.from.coords.lat, connection.from.coords.lng],
      [connection.to.coords.lat, connection.to.coords.lng],
    ],
    distanceKm: haversineDistance(connection.from.coords, connection.to.coords),
    durationMinutes: connection.durationMinutes,
  };
  const [toStop, line, fromStop] = await Promise.all([
    accessSegment(from, connection.from, accessModes, "busStop", "to"),
    fetchRoadSegment(connection.from, connection.to, "bus").catch(() => straight),
    accessSegment(connection.to, to, accessModes, "busStop", "from"),
  ]);
  return buildResult([
    toStop,
    { ...line, mode: "bus", durationMinutes: connection.durationMinutes, label: connection.operator },
    fromStop,
  ]);
}

export async function computeBusRoute(
  from: { name: string; coords: LatLng },
  to: { name: string; coords: LatLng },
  allowedAccessModes: TransportMode[]
): Promise<RouteResult> {
  const accessModes = allowedAccessModes.filter((m) => m !== "bus");
  if (haversineDistance(from.coords, to.coords) >= 15) {
    const timetable = await timetableBusRoute(from, to, accessModes.length > 0 ? accessModes : ["walking"]);
    if (timetable) return timetable;
  }

  const depCandidates = findNearestSorted(from.coords, busStations, 3);
  const arrCandidates = findNearestSorted(to.coords, busStations, 3);
  let dep = depCandidates[0], arr = arrCandidates[0];

  if (dep.id === arr.id) {
    if (arrCandidates.length > 1) arr = arrCandidates[1];
    if (dep.id === arr.id && depCandidates.length > 1) { dep = depCandidates[1]; arr = arrCandidates[0]; }
  }

  if (dep.id === arr.id || haversineDistance(from.coords, to.coords) < 15) {
    const seg = await fetchRoadSegment(from, to, "bus" as "car");
    return buildResult([{ ...seg, mode: "bus" }]);
  }

  const accessOnly = allowedAccessModes.filter((m) => m !== "bus");
  const [toStation, fromStation] = await Promise.all([
    accessSegment(from, { name: dep.name, coords: dep.coords }, accessOnly.length > 0 ? accessOnly : ["walking"], "busStop", "to"),
    accessSegment({ name: arr.name, coords: arr.coords }, to, accessOnly.length > 0 ? accessOnly : ["walking"], "busStop", "from"),
  ]);

  return buildResult([toStation, await busLongSegment({ name: dep.name, coords: dep.coords }, { name: arr.name, coords: arr.coords }), fromStation]);
}

export const SHORT_HAUL_RAIL_THRESHOLD_MIN = 150; // 2h30

export const AIRPORT_CHECKIN_MIN = 90;
export const AIRPORT_EXIT_MIN = 20;
export const AIRPORT_TIME_MIN = AIRPORT_CHECKIN_MIN + AIRPORT_EXIT_MIN;

function isInMetropolitanFrance(p: LatLng): boolean {
  return p.lat >= 41.2 && p.lat <= 51.2 && p.lng >= -5.4 && p.lng <= 9.8;
}

const LOCAL_RAIL_MODES = ["RER", "TRANSILIEN", "METRO", "MÉTRO", "TRAMWAY", "TRAM", "BUS", "NAVETTE", "CAR"];
const MIN_MAIN_LEG_MIN = 25;
function isLongDistanceLeg(mode: string): boolean {
  const m = (mode || "").toUpperCase();
  return m !== "" && !LOCAL_RAIL_MODES.some((l) => m.includes(l));
}

async function railMainLegForPair(fromSncfId: string, toSncfId: string): Promise<number | null> {
  try {
    const res = await fetch(
      `/api/trains/search?from=${encodeURIComponent(fromSncfId)}&to=${encodeURIComponent(toSncfId)}`
    );
    if (!res.ok) return null;
    const journeys = ((await res.json()).journeys || []) as {
      trains?: { type?: string; departureTime?: string; arrivalTime?: string }[];
    }[];

    let best: number | null = null;
    for (const j of journeys) {
      const mainLegs = (j.trains || [])
        .map((t) => {
          const d = t.departureTime ? Date.parse(t.departureTime) : NaN;
          const a = t.arrivalTime ? Date.parse(t.arrivalTime) : NaN;
          const minutes = Number.isFinite(d) && Number.isFinite(a) ? (a - d) / 60000 : NaN;
          return { intercity: isLongDistanceLeg(t.type || ""), minutes };
        })
        .filter((l) => l.intercity && Number.isFinite(l.minutes) && l.minutes >= MIN_MAIN_LEG_MIN);
      if (mainLegs.length === 1) {
        best = best == null ? mainLegs[0].minutes : Math.min(best, mainLegs[0].minutes);
      }
    }
    return best;
  } catch {
    return null;
  }
}

// Up to 9 SNCF journeys per check: computed once per city pair (~1 km) per session.
// Failures (null) are not kept, so a later attempt can still succeed.
const railDurationCache = new Map<string, Promise<number | null>>();

function railJourneyDurationMin(
  from: { name: string; coords: LatLng },
  to: { name: string; coords: LatLng }
): Promise<number | null> {
  const key = [from.coords, to.coords].map((c) => `${c.lat.toFixed(2)},${c.lng.toFixed(2)}`).join("|");
  const known = railDurationCache.get(key);
  if (known) return known;
  const run = computeRailJourneyDurationMin(from, to).then((d) => {
    if (d == null) railDurationCache.delete(key);
    return d;
  });
  railDurationCache.set(key, run);
  return run;
}

async function computeRailJourneyDurationMin(
  from: { name: string; coords: LatLng },
  to: { name: string; coords: LatLng }
): Promise<number | null> {
  const [depStations, arrStations] = await Promise.all([
    fetchNearbyStations(from.coords),
    fetchNearbyStations(to.coords),
  ]);
  const deps = depStations.filter((s) => s.sncfId).slice(0, 5);
  const arrs = arrStations.filter((s) => s.sncfId).slice(0, 5);
  if (!deps.length || !arrs.length) return null;

  const pairs = new Map<string, [string, string]>();
  for (const a of arrs) pairs.set(`${deps[0].sncfId}|${a.sncfId}`, [deps[0].sncfId!, a.sncfId!]);
  for (const d of deps) pairs.set(`${d.sncfId}|${arrs[0].sncfId}`, [d.sncfId!, arrs[0].sncfId!]);

  const results = await Promise.all(
    [...pairs.values()].filter(([f, t]) => f !== t).map(([f, t]) => railMainLegForPair(f, t))
  );
  const valid = results.filter((d): d is number => d != null);
  return valid.length ? Math.min(...valid) : null;
}

export async function isShortHaulFlightBanned(
  from: { name: string; coords: LatLng },
  to: { name: string; coords: LatLng }
): Promise<boolean> {
  if (!isInMetropolitanFrance(from.coords) || !isInMetropolitanFrance(to.coords)) return false;
  const rail = await railJourneyDurationMin(from, to);
  return rail !== null && rail < SHORT_HAUL_RAIL_THRESHOLD_MIN;
}

export async function computePlaneRoute(
  from: { name: string; coords: LatLng },
  to: { name: string; coords: LatLng },
  allowedAccessModes: TransportMode[]
): Promise<RouteResult> {
  const depCandidates = findNearestSorted(from.coords, airports, 3);
  const arrCandidates = findNearestSorted(to.coords, airports, 3);
  let dep = depCandidates[0], arr = arrCandidates[0];

  if (dep.id === arr.id) {
    if (arrCandidates.length > 1) arr = arrCandidates[1];
    if (dep.id === arr.id && depCandidates.length > 1) { dep = depCandidates[1]; arr = arrCandidates[0]; }
    if (dep.id === arr.id) throw new Error("Meme aeroport - avion pas adapte");
  }

  const [toAirport, fromAirport] = await Promise.all([
    accessSegment(from, { name: dep.name, coords: dep.coords }, allowedAccessModes, "airport", "to"),
    accessSegment({ name: arr.name, coords: arr.coords }, to, allowedAccessModes, "airport", "from"),
  ]);

  const result = buildResult([toAirport, planeSegment({ name: dep.name, coords: dep.coords }, { name: arr.name, coords: arr.coords }), fromAirport]);
  return { ...result, totalDurationMinutes: result.totalDurationMinutes + AIRPORT_TIME_MIN };
}

export async function computeTrainRoute(
  from: { name: string; coords: LatLng },
  to: { name: string; coords: LatLng },
  allowedAccessModes: TransportMode[]
): Promise<RouteResult> {
  const [depStations, arrStations] = await Promise.all([
    fetchNearbyStations(from.coords),
    fetchNearbyStations(to.coords),
  ]);

  if (depStations.length === 0 || arrStations.length === 0) {
    throw new Error("Aucune gare trouvee a proximite");
  }

  const pair = pickStationPair(from.coords, to.coords, depStations, arrStations);
  if (!pair) throw new Error("Pas de gares differentes trouvees");
  const [dep, arr] = pair;

  const depPoint = { name: dep.name, coords: dep.coords, sncfId: dep.sncfId };
  const arrPoint = { name: arr.name, coords: arr.coords, sncfId: arr.sncfId };

  const [toStation, fromStation] = await Promise.all([
    accessSegment(from, depPoint, allowedAccessModes, "station", "to"),
    accessSegment(arrPoint, to, allowedAccessModes, "station", "from"),
  ]);

  const midSegments = await trainSegments(depPoint, arrPoint);
  return buildResult([toStation, ...midSegments, fromStation]);
}

export async function computeMultimodalRoute(
  from: { name: string; coords: LatLng },
  to: { name: string; coords: LatLng },
  allowedModes: TransportMode[]
): Promise<RouteResult> {
  const dist = haversineDistance(from.coords, to.coords);
  const access = extractAccessModes(allowedModes);
  const candidates: Promise<RouteResult | null>[] = [];

  if (allowedModes.includes("walking") && dist < 10) candidates.push(computeDirectRoute(from, to, "walking").catch(() => null));
  if (allowedModes.includes("car")) candidates.push(computeDirectRoute(from, to, "car").catch(() => null));
  if (allowedModes.includes("bus")) candidates.push(computeBusRoute(from, to, access).catch(() => null));
  if (allowedModes.includes("train") && dist > 20) candidates.push(computeTrainRoute(from, to, access).catch(() => null));
  if (allowedModes.includes("plane") && dist > 150 && !(await isShortHaulFlightBanned(from, to))) {
    candidates.push(computePlaneRoute(from, to, access).catch(() => null));
  }

  if (candidates.length === 0) return computeDirectRoute(from, to, "car");
  const results = (await Promise.all(candidates)).filter(Boolean) as RouteResult[];
  if (results.length === 0) return computeDirectRoute(from, to, "car");
  return results.reduce((best, r) => r.totalDurationMinutes < best.totalDurationMinutes ? r : best);
}

export async function computeRoute(
  from: { name: string; coords: LatLng },
  to: { name: string; coords: LatLng },
  modes: TransportMode[]
): Promise<RouteResult> {
  const access = extractAccessModes(modes);
  if (modes.length === 1) {
    switch (modes[0]) {
      case "car": case "walking": return computeDirectRoute(from, to, modes[0]);
      case "bus": return computeBusRoute(from, to, access);
      case "plane":
        if (await isShortHaulFlightBanned(from, to)) return computeTrainRoute(from, to, access);
        return computePlaneRoute(from, to, access);
      case "train": return computeTrainRoute(from, to, access);
    }
  }
  return computeMultimodalRoute(from, to, modes);
}
