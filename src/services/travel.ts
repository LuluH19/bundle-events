import { LatLng, RouteOption, TrainJourney, FlightInfo, TimesStatus, TransportMode } from "@/src/types";
import { computeDirectRoute, computeBusRoute, computePlaneRoute, computeTrainRoute, isShortHaulFlightBanned, lookupNearbyStations } from "@/src/utils/algorithms/routing";
import { pickStationPair } from "@/src/utils/algorithms/stations";
import { haversineDistance } from "@/src/utils/algorithms/geodesic";
import { airports } from "@/src/utils/constants/airports";
import { priceEstimate, findNearest } from "@/src/utils/travel";
import { dateOnly } from "@/src/utils/date";

export async function computeOptions(
  from: { name: string; coords: LatLng },
  to: { name: string; coords: LatLng }
): Promise<RouteOption[]> {
  const dist = haversineDistance(from.coords, to.coords);
  const promises: Promise<RouteOption | null>[] = [];

  const addOption = async (promise: Promise<import("@/src/types").RouteResult>, mode: TransportMode, accessMode?: TransportMode) => {
    try {
      const route = await promise;
      return {
        id: `${mode}-${accessMode || "direct"}`,
        mode,
        accessMode,
        route,
        durationMin: route.totalDurationMinutes,
        distanceKm: route.totalDistanceKm,
        price: priceEstimate(mode, route.totalDistanceKm),
      } as RouteOption;
    } catch {
      return null;
    }
  };

  if (dist < 8) {
    promises.push(addOption(computeDirectRoute(from, to, "walking"), "walking"));
  }
  promises.push(addOption(computeDirectRoute(from, to, "car"), "car"));
  
  if (dist > 10) {
    promises.push(addOption(computeBusRoute(from, to, ["walking"]), "bus", "walking"));
    promises.push(addOption(computeBusRoute(from, to, ["car"]), "bus", "car"));
  }
  
  if (dist > 20) {
    promises.push(addOption(computeTrainRoute(from, to, ["walking"]), "train", "walking"));
    promises.push(addOption(computeTrainRoute(from, to, ["bus"]), "train", "bus"));
    promises.push(addOption(computeTrainRoute(from, to, ["train"]), "train", "train"));
    promises.push(addOption(computeTrainRoute(from, to, ["car"]), "train", "car"));
  }
  
  if (dist > 200 && !(await isShortHaulFlightBanned(from, to))) {
    promises.push(addOption(computePlaneRoute(from, to, ["walking"]), "plane", "walking"));
    promises.push(addOption(computePlaneRoute(from, to, ["bus"]), "plane", "bus"));
    promises.push(addOption(computePlaneRoute(from, to, ["train"]), "plane", "train"));
    promises.push(addOption(computePlaneRoute(from, to, ["car"]), "plane", "car"));
  }

  const results = await Promise.all(promises);
  // Filter out duplicates (sometimes computePlaneRoute with 'walking' falls back to 'car' if too far, returning same result)
  const uniqueOptions = new Map<string, RouteOption>();
  for (const r of results.filter(Boolean) as RouteOption[]) {
    // create a unique key based on segments length and duration
    const key = r.mode + "-" + r.route.segments.length + "-" + Math.round(r.durationMin / 5) * 5;
    if (!uniqueOptions.has(key)) uniqueOptions.set(key, r);
  }

  return Array.from(uniqueOptions.values()).sort((a, b) => a.durationMin - b.durationMin);
}

/** `503 { degraded: true }`, any other error status or a network failure: the service could not answer. */
async function fetchTimes<T>(url: string, field: "flights" | "journeys"): Promise<{ items: T[]; status: TimesStatus }> {
  try {
    const res = await fetch(url);
    if (!res.ok) return { items: [], status: "unavailable" };
    const items = ((await res.json())[field] || []) as T[];
    return { items, status: items.length ? "ok" : "none" };
  } catch {
    return { items: [], status: "unavailable" };
  }
}

export async function fetchFlightInfo(
  from: LatLng,
  to: LatLng,
  departISO?: string
): Promise<{ flights: FlightInfo[]; status: TimesStatus }> {
  const dep = findNearest(from, airports);
  const arr = findNearest(to, airports);
  if (dep.id === arr.id) return { flights: [], status: "none" };
  const params = new URLSearchParams({ origin: dep.iataCode, destination: arr.iataCode });
  if (departISO) params.set("departure_at", dateOnly(departISO));
  const { items, status } = await fetchTimes<FlightInfo>(`/api/flights/search?${params}`, "flights");
  return { flights: items, status };
}

export async function fetchTrainInfo(
  from: LatLng,
  to: LatLng,
  dateTimeISO?: string,
  represents: "departure" | "arrival" = "departure"
): Promise<{ journeys: TrainJourney[]; status: TimesStatus }> {
  const [ds, as] = await Promise.all([lookupNearbyStations(from), lookupNearbyStations(to)]);
  const pair = pickStationPair(from, to, ds.stations, as.stations);
  // No pair because the station lookup failed or SNCF is down: the timetable was never asked.
  if (!pair) return { journeys: [], status: ds.degraded || as.degraded ? "unavailable" : "none" };
  const [dep, arr] = pair;
  const params = new URLSearchParams({ from: dep.sncfId, to: arr.sncfId });
  if (dateTimeISO) {
    params.set("datetime", dateTimeISO);
    params.set("represents", represents);
  }
  const { items, status } = await fetchTimes<TrainJourney>(`/api/trains/search?${params}`, "journeys");
  return { journeys: items, status };
}
