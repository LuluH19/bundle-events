import { LatLng, RouteOption, TrainJourney, FlightInfo, TransportMode } from "@/src/types";
import { computeDirectRoute, computeBusRoute, computePlaneRoute, computeTrainRoute, fetchNearbyStations, isShortHaulFlightBanned } from "@/src/utils/algorithms/routing";
import { pickStationPair } from "@/src/utils/algorithms/stations";
import { haversineDistance } from "@/src/utils/algorithms/geodesic";
import { airports } from "@/src/utils/constants/airports";
import { priceEstimate, findNearest } from "@/src/utils/travel";
import { stationSearchTime } from "@/src/utils/algorithms/timed-segments";
import { mainSpan, spanDepartureAt } from "@/src/utils/algorithms/price";
import { dateOnly, type SearchDateTime } from "@/src/utils/date";

export async function computeOptions(
  from: { name: string; coords: LatLng },
  to: { name: string; coords: LatLng }
): Promise<RouteOption[]> {
  const dist = haversineDistance(from.coords, to.coords);
  const promises: Promise<RouteOption | null>[] = [];

  const addOption = async (promise: Promise<import("@/src/types").RouteResult>, mode: TransportMode, accessMode?: RouteOption["accessMode"]) => {
    try {
      const route = await promise;
      if (accessMode === "transit" && !route.segments.some(s => s.access && s.localMode)) return null;
      return {
        id: `${mode}-${accessMode || "direct"}`,
        mode,
        accessMode,
        route,
        durationMin: route.totalDurationMinutes,
        distanceKm: route.totalDistanceKm,
        price: priceEstimate(mode, route.segments.reduce((km, s) => km + (s.localMode && s.access ? 0 : s.distanceKm), 0)),
      } as RouteOption;
    } catch {
      return null;
    }
  };

  if (dist < 8) {
    promises.push(addOption(computeDirectRoute(from, to, "walking"), "walking"));
  }
  promises.push(addOption(computeDirectRoute(from, to, "car"), "car"));
  
  const accessModes = ["walking", "car", "transit"] as const;
  for (const access of accessModes) {
    if (dist > 10) promises.push(addOption(computeBusRoute(from, to, [access]), "bus", access));
    if (dist > 20) promises.push(addOption(computeTrainRoute(from, to, [access]), "train", access));
  }
  if (dist > 200 && !(await isShortHaulFlightBanned(from, to))) {
    for (const access of accessModes) {
      promises.push(addOption(computePlaneRoute(from, to, [access]), "plane", access));
    }
  }

  // A local line remains a distinct choice even if a car takes equally long.
  const uniqueOptions = new Map<string, RouteOption>();
  for (const option of await Promise.all(promises)) {
    if (!option) continue;
    const steps = option.route.segments.map(s => s.localMode ? `local-${s.localMode}` : s.mode).join(",");
    const key = `${option.mode}:${steps}:${Math.round(option.durationMin / 5)}`;
    if (!uniqueOptions.has(key)) uniqueOptions.set(key, option);
  }

  return Array.from(uniqueOptions.values()).sort((a, b) => a.durationMin - b.durationMin);
}

export async function fetchFlightInfo(
  from: LatLng,
  to: LatLng,
  departISO?: string,
  option?: RouteOption,
  search?: SearchDateTime | null
): Promise<FlightInfo[]> {
  const dep = findNearest(from, airports);
  const arr = findNearest(to, airports);
  if (dep.id === arr.id) return [];
  try {
    const params = new URLSearchParams({ origin: dep.iataCode, destination: arr.iataCode });
    const flight = option && mainSpan(option);
    const departure = option && flight && search ? spanDepartureAt(option, flight, search) : departISO;
    if (departure) params.set("departure_at", dateOnly(departure));
    const res = await fetch(`/api/flights/search?${params}`);
    if (!res.ok) return [];
    const data = await res.json();
    return data.flights || [];
  } catch {
    return [];
  }
}

export async function fetchTrainInfo(
  from: LatLng,
  to: LatLng,
  dateTimeISO?: string,
  represents: "departure" | "arrival" = "departure",
  option?: RouteOption
): Promise<TrainJourney[]> {
  try {
    const [ds, as] = await Promise.all([fetchNearbyStations(from), fetchNearbyStations(to)]);
    const pair = pickStationPair(from, to, ds, as);
    if (!pair) return [];
    const [dep, arr] = pair;
    const params = new URLSearchParams({ from: dep.sncfId, to: arr.sncfId });
    if (dateTimeISO) {
      params.set("datetime", option ? stationSearchTime(option, dateTimeISO, represents) : dateTimeISO);
      params.set("represents", represents);
    }
    const res = await fetch(`/api/trains/search?${params}`);
    if (!res.ok) return [];
    return (await res.json()).journeys || [];
  } catch {
    return [];
  }
}
