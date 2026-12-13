import type { FlightInfo, RouteOption, RouteSegment, TrainJourney } from "@/src/types";
import { dateOnly, DEFAULT_OUTBOUND_TIME, DEFAULT_RETURN_TIME } from "@/src/utils/date";
import { segmentMinutes } from "./segments";
import { localModeFor } from "@/src/utils/sncf-display";
import { AIRPORT_CHECKIN_MIN, AIRPORT_EXIT_MIN } from "@/src/utils/constants/airports";

export function addMinutesToIso(iso: string, minutes: number): string {
  if (!iso) return "";
  const [d, t = "00:00"] = iso.split("T");
  const [y, mo, day] = d.split("-").map(Number);
  const [h, mi, s = 0] = t.split(":").map(Number);
  if ([y, mo, day, h, mi].some((v) => Number.isNaN(v))) return iso;

  const dt = new Date(Date.UTC(y, mo - 1, day, h, mi, Number(s)));
  dt.setUTCMinutes(dt.getUTCMinutes() + Math.round(minutes));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}T${pad(dt.getUTCHours())}:${pad(dt.getUTCMinutes())}:${pad(dt.getUTCSeconds())}`;
}

export function diffMinutesIso(isoStart: string, isoEnd: string): number {
  if (!isoStart || !isoEnd) return 0;
  const parse = (iso: string) => {
    const [d, t = "00:00"] = iso.split("T");
    const [y, mo, day] = d.split("-").map(Number);
    const [h, mi, s = 0] = t.split(":").map(Number);
    return Date.UTC(y, mo - 1, day, h, mi, Number(s));
  };
  const t1 = parse(isoStart);
  const t2 = parse(isoEnd);
  if (Number.isNaN(t1) || Number.isNaN(t2)) return 0;
  return Math.round((t2 - t1) / 60000);
}

export interface TimedSegmentsParams {
  option: RouteOption;
  journey?: TrainJourney;
  flights?: FlightInfo[];
  date?: string;
  arriveBy?: string;
  leaveAfter?: string;
  isReturn?: boolean;
}

export interface LegTiming {
  departureTime?: string;
  arrivalTime?: string;
  departureDate?: string;
  segments: RouteSegment[];
  totalWaitMinutes: number;
}

// Accumulate before rounding: a series of short walks and waits must not drift by minutes.
function timedSequence(segments: RouteSegment[], start: string): RouteSegment[] {
  let elapsed = 0;
  return segments.map(seg => {
    const departureTime = addMinutesToIso(start, elapsed);
    elapsed += seg.durationMinutes;
    const arrivalTime = addMinutesToIso(start, elapsed);
    elapsed += seg.waitTimeMinutes ?? 0;
    return { ...seg, departureTime, arrivalTime };
  });
}

function stationLeg(seg: RouteSegment) {
  return seg.mode === "train" && !seg.access;
}

/** Convert the door-to-door constraint to the station time queried by SNCF. */
export function stationSearchTime(option: RouteOption, iso: string, represents: "departure" | "arrival"): string {
  const segments = option.route.segments;
  if (!segments.some(s => s.access && s.localMode)) return iso;
  const before = represents === "departure";
  const index = before ? segments.findIndex(stationLeg) : segments.findLastIndex(stationLeg);
  if (index < 0) return iso;
  const access = before ? segments.slice(0, index) : segments.slice(index + 1);
  return addMinutesToIso(iso, (before ? 1 : -1) * Math.ceil(segmentMinutes(access)));
}

export function resolveTimedSegments(params: TimedSegmentsParams): RouteSegment[] {
  const { option, journey, flights, date, arriveBy, leaveAfter, isReturn } = params;
  const rawSegments = option.route.segments || [];
  if (rawSegments.length === 0) return [];

  // 1. Train option with SNCF journey details
  if (option.mode === "train" && journey?.trains && journey.trains.length > 0) {
    const trains = journey.trains;
    const stationLegs = rawSegments.filter(stationLeg);
    const beforeAccess = rawSegments.slice(0, Math.max(0, rawSegments.findIndex(stationLeg)));
    const afterAccess = stationLegs.length ? rawSegments.slice(rawSegments.findLastIndex(stationLeg) + 1) : [];
    const firstTrainDep = trains[0].departureTime || journey.departureAt;
    const timedBefore = timedSequence(beforeAccess, addMinutesToIso(firstTrainDep, -Math.round(segmentMinutes(beforeAccess))));

    // Build or align train segments
    const timedTrains: RouteSegment[] = trains.map((t, i) => {
      const nextT = trains[i + 1];
      const waitTime =
        t.waitTimeAfterMinutes ??
        (nextT?.departureTime && t.arrivalTime ? Math.max(0, diffMinutesIso(t.arrivalTime, nextT.departureTime)) : undefined);

      const existingSeg = stationLegs[i];
      const duration =
        t.departureTime && t.arrivalTime ? Math.max(1, diffMinutesIso(t.departureTime, t.arrivalTime)) : existingSeg?.durationMinutes ?? 60;

      return {
        from: {
          name: t.departureStation || existingSeg?.from.name || "Gare de départ",
          coords: existingSeg?.from.coords || { lat: 0, lng: 0 },
        },
        to: {
          name: t.arrivalStation || existingSeg?.to.name || "Gare d'arrivée",
          coords: existingSeg?.to.coords || { lat: 0, lng: 0 },
        },
        mode: "train" as const,
        localMode: localModeFor(t.name || ""),
        coordinates: existingSeg?.coordinates || [],
        distanceKm: existingSeg?.distanceKm || 0,
        durationMinutes: duration,
        color: existingSeg?.color,
        label: `${t.name} ${t.number}`.trim() || existingSeg?.label || "Train SNCF",
        departureTime: t.departureTime,
        arrivalTime: t.arrivalTime,
        departurePlatform: t.departurePlatform,
        arrivalPlatform: t.arrivalPlatform,
        waitTimeMinutes: waitTime,
      };
    });

    const lastTrainArr = trains[trains.length - 1].arrivalTime || journey.arrivalAt;
    const timedAfter = timedSequence(afterAccess, lastTrainArr);
    return [...timedBefore, ...timedTrains, ...timedAfter];
  }

  // 2. Flight option with flight info
  if (option.mode === "plane" && flights && flights.length > 0 && flights[0].departureAt) {
    const flight = flights[0];
    const flightIndex = rawSegments.findIndex((s) => s.mode === "plane");
    const beforeAccess = flightIndex > 0 ? rawSegments.slice(0, flightIndex) : [];
    const afterAccess = flightIndex >= 0 && flightIndex < rawSegments.length - 1 ? rawSegments.slice(flightIndex + 1) : [];

    const beforeDuration = Math.round(segmentMinutes(beforeAccess)) + AIRPORT_CHECKIN_MIN;
    const timedBefore = timedSequence(beforeAccess, addMinutesToIso(flight.departureAt, -beforeDuration));
    const last = timedBefore.at(-1);
    if (last) last.waitTimeMinutes = (last.waitTimeMinutes ?? 0) + AIRPORT_CHECKIN_MIN;

    const flightArr = addMinutesToIso(flight.departureAt, flight.durationMinutes);
    const planeSeg = rawSegments[flightIndex] || {
      from: { name: "Aéroport", coords: { lat: 0, lng: 0 } },
      to: { name: "Aéroport", coords: { lat: 0, lng: 0 } },
      mode: "plane" as const,
      coordinates: [],
      distanceKm: option.distanceKm,
      durationMinutes: flight.durationMinutes,
    };

    const timedPlane: RouteSegment = {
      ...planeSeg,
      departureTime: flight.departureAt,
      arrivalTime: flightArr,
      label: `${flight.airline} ${flight.flightNumber}`.trim() || planeSeg.label,
      waitTimeMinutes: afterAccess.length > 0 ? AIRPORT_EXIT_MIN : undefined,
    };

    const timedAfter = timedSequence(afterAccess, addMinutesToIso(flightArr, AIRPORT_EXIT_MIN));
    return [...timedBefore, timedPlane, ...timedAfter];
  }

  // 3. General mode (car, bus, walking, or unlinked timetable)
  const baseDay = date ? dateOnly(date) : dateOnly(new Date().toISOString());
  let startTime: string;

  if (isReturn) {
    const time = leaveAfter || DEFAULT_RETURN_TIME;
    startTime = `${baseDay}T${time.length === 5 ? `${time}:00` : time}`;
  } else if (arriveBy) {
    const arrTime = `${baseDay}T${arriveBy.length === 5 ? `${arriveBy}:00` : arriveBy}`;
    startTime = addMinutesToIso(arrTime, -option.durationMin);
  } else {
    startTime = `${baseDay}T${DEFAULT_OUTBOUND_TIME}:00`;
  }

  const steps = rawSegments.map((seg, i) => {
    const next = rawSegments[i + 1];
    if (next?.mode === "plane") return { ...seg, waitTimeMinutes: (seg.waitTimeMinutes ?? 0) + AIRPORT_CHECKIN_MIN };
    if (seg.mode === "plane" && next) return { ...seg, waitTimeMinutes: AIRPORT_EXIT_MIN };
    if (next && !seg.access && !next.access && !seg.localMode && !next.localMode &&
      seg.mode !== "walking" && next.mode !== "walking" && seg.mode !== "car" && next.mode !== "car") {
      return { ...seg, waitTimeMinutes: seg.waitTimeMinutes ?? 15 };
    }
    return seg;
  });
  return timedSequence(steps, startTime);
}

export function getLegTiming(params: TimedSegmentsParams): LegTiming {
  const segments = resolveTimedSegments(params);
  const departureTime = segments[0]?.departureTime;
  const arrivalTime = segments[segments.length - 1]?.arrivalTime;
  const departureDate = departureTime ? dateOnly(departureTime) : params.date ? dateOnly(params.date) : undefined;
  const totalWaitMinutes = segments.reduce((sum, s) => sum + (s.waitTimeMinutes || 0), 0);

  return {
    departureTime,
    arrivalTime,
    departureDate,
    segments,
    totalWaitMinutes,
  };
}

