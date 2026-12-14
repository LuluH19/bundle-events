import type { RouteSegment, SNCFSection } from "@/src/types";
import { haversineDistance } from "@/src/utils/algorithms/geodesic";
import { normalizeStationName, segmentMinutes } from "@/src/utils/algorithms/segments";
import { localModeFor, sncfTrainName } from "@/src/utils/sncf-display";

type Section = SNCFSection & { duration: number; mode?: string };
type Journey = { sections?: Section[] };

function stopPoint(place: Section["from"]): [number, number] | null {
  const coord = place?.stop_point?.coord ?? place?.coord ?? place?.address?.coord ?? place?.stop_area?.coord;
  if (!coord || !String(coord.lat ?? "").trim() || !String(coord.lon ?? "").trim()) return null;
  return [Number(coord.lon), Number(coord.lat)];
}

function localJourney(sections: Section[]): RouteSegment[] | null {
  const segments: RouteSegment[] = [];
  for (const section of sections) {
    if (!section || !Number.isFinite(section.duration) || section.duration < 0) return null;
    const durationMinutes = section.duration / 60;
    const from = section.from?.name;
    const to = section.to?.name;
    if (durationMinutes === 0 && ["street_network", "crow_fly", "transfer"].includes(section.type)) continue;
    if (section.type !== "waiting" && (typeof from !== "string" || typeof to !== "string")) return null;
    // Keep platform changes even when the station has no separate walking geometry.
    const inStation = section.type === "transfer" && from && to && normalizeStationName(from) === normalizeStationName(to);
    const previous = segments.at(-1);
    if (section.type === "waiting" || (inStation && previous)) {
      // The reference search time is arbitrary. Only waits after the first ride matter.
      const intermediate = section.type !== "waiting" || segments.some(s => s.localMode);
      if (previous && intermediate) previous.waitTimeMinutes = (previous.waitTimeMinutes ?? 0) + durationMinutes;
      continue;
    }

    const ride = section.type === "public_transport" || section.type === "on_demand_transport";
    const info = section.display_informations;
    const type = info?.commercial_mode || info?.physical_mode || "";
    const localMode = ride && typeof type === "string" ? localModeFor(type) : undefined;
    const line = info?.label || info?.code;
    if (ride) {
      // Reject the whole candidate, never bridge a missing or intercity section.
      if (!localMode || durationMinutes === 0 || (line != null && typeof line !== "string")) return null;
    } else {
      if (!["street_network", "crow_fly", "transfer"].includes(section.type) ||
        (section.mode && section.mode !== "walking")) return null;
    }

    let points = section.geojson?.coordinates;
    if (!ride && !points?.length) {
      const start = stopPoint(section.from);
      const end = stopPoint(section.to);
      if (!start || !end) {
        if (inStation && !previous) continue;
        return null;
      }
      points = [start, end];
    }
    if (!from || !to || !Array.isArray(points) || points.length < 2) return null;
    const coordinates: [number, number][] = [];
    let distanceKm = 0;
    for (const point of points) {
      if (!Array.isArray(point) || point.length !== 2) return null;
      const [lng, lat] = point;
      if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) return null;
      const last = coordinates.at(-1);
      if (last) distanceKm += haversineDistance({ lat: last[0], lng: last[1] }, { lat, lng });
      coordinates.push([lat, lng]);
    }
    const start = coordinates[0];
    const end = coordinates[coordinates.length - 1];
    segments.push({
      from: { name: from, coords: { lat: start[0], lng: start[1] } },
      to: { name: to, coords: { lat: end[0], lng: end[1] } },
      mode: !localMode ? "walking" : localMode === "bus" || localMode === "shuttle" ? "bus" : "train",
      access: true,
      localMode,
      label: ride ? sncfTrainName({ commercial_mode: type, label: line }, section.links) : "À pied",
      coordinates,
      durationMinutes,
      distanceKm,
    });
  }
  if (!segments.some(s => s.localMode)) return null;

  // Do not store reverse-geocoded addresses in the shared cache. The caller knows the endpoints.
  segments[0].from.name = "";
  const last = segments[segments.length - 1];
  last.to.name = "";
  delete last.waitTimeMinutes;
  return segments;
}

export function fastestLocalJourney(journeys: Journey[]): RouteSegment[] {
  let best: RouteSegment[] = [];
  let fastest = Infinity;
  for (const journey of journeys) {
    if (!Array.isArray(journey?.sections)) continue;
    const segments = localJourney(journey.sections);
    if (!segments) continue;
    const minutes = segmentMinutes(segments);
    if (minutes < fastest) {
      best = segments;
      fastest = minutes;
    }
  }
  return best;
}
