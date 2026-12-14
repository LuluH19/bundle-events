import type { FlightInfo, RouteOption, RouteSegment, TrainJourney } from "@/src/types";
import { DEFAULT_OUTBOUND_TIME, DEFAULT_RETURN_TIME, dateOnly, isClockTime, localIsoDate, localIsoMs, toLocalIso } from "@/src/utils/date";
import { segmentMinutes } from "./segments";
import { localModeFor } from "@/src/utils/sncf-display";
import { AIRPORT_CHECKIN_MIN, AIRPORT_EXIT_MIN } from "@/src/utils/constants/airports";

/** A duration in minutes we can add: finite and not negative, else 0. */
function safeMinutes(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

export function addMinutesToIso(iso: string, minutes: number): string {
  if (!iso) return "";
  const ms = localIsoMs(iso);
  if (Number.isNaN(ms)) return "";
  const dt = new Date(ms + Math.round(Number.isFinite(minutes) ? minutes : 0) * 60000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}T${pad(dt.getUTCHours())}:${pad(dt.getUTCMinutes())}:${pad(dt.getUTCSeconds())}`;
}

export function diffMinutesIso(isoStart: string, isoEnd: string): number {
  if (!isoStart || !isoEnd) return 0;
  const t1 = localIsoMs(isoStart);
  const t2 = localIsoMs(isoEnd);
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

/**
 * Times every segment of a leg. Inputs come from providers and from stored trips, so each one is
 * checked first: a bad duration counts as 0 min, a bad flight or train time falls back to the
 * general timeline, and any time still invalid at the end is dropped rather than shown.
 */
export function resolveTimedSegments(params: TimedSegmentsParams): RouteSegment[] {
  const rawSegments = (params.option.route?.segments || []).map((seg) => ({
    ...seg,
    durationMinutes: safeMinutes(seg.durationMinutes),
    waitTimeMinutes: seg.waitTimeMinutes == null ? undefined : safeMinutes(seg.waitTimeMinutes),
  }));
  if (rawSegments.length === 0) return [];
  const option = { ...params.option, durationMin: safeMinutes(params.option.durationMin), route: { ...params.option.route, segments: rawSegments } };
  const flights = (params.flights || [])
    .map((f) => ({ ...f, departureAt: toLocalIso(f.departureAt) ?? "", durationMinutes: safeMinutes(f.durationMinutes) }))
    .filter((f) => f.departureAt);
  const journey = sanitizeJourney(params.journey);

  return buildTimedSegments({ ...params, option, flights, journey }).map((seg) => {
    const departureTime = toLocalIso(seg.departureTime) ?? undefined;
    const arrivalTime = toLocalIso(seg.arrivalTime) ?? undefined;
    const waitTimeMinutes = seg.waitTimeMinutes == null ? undefined : safeMinutes(seg.waitTimeMinutes) || undefined;
    return { ...seg, departureTime, arrivalTime, waitTimeMinutes };
  });
}

/**
 * The journey with invalid times blanked. Undefined when neither the first departure nor the last
 * arrival is known, so the leg falls back to the general timeline.
 */
function sanitizeJourney(journey?: TrainJourney): TrainJourney | undefined {
  if (!journey?.trains?.length) return undefined;
  const trains = journey.trains.map((t) => ({
    ...t,
    departureTime: toLocalIso(t.departureTime) ?? "",
    arrivalTime: toLocalIso(t.arrivalTime) ?? "",
    waitTimeAfterMinutes: t.waitTimeAfterMinutes == null ? undefined : safeMinutes(t.waitTimeAfterMinutes),
  }));
  const departureAt = trains[0].departureTime || toLocalIso(journey.departureAt) || "";
  const arrivalAt = trains[trains.length - 1].arrivalTime || toLocalIso(journey.arrivalAt) || "";
  if (!departureAt || !arrivalAt) return undefined;
  return { ...journey, departureAt, arrivalAt, trains };
}

function buildTimedSegments(params: TimedSegmentsParams): RouteSegment[] {
  const { option, journey, flights, date, arriveBy, leaveAfter, isReturn } = params;
  const rawSegments = option.route.segments;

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

    const flightMinutes = flight.durationMinutes || rawSegments[flightIndex]?.durationMinutes || 0;
    const flightArr = addMinutesToIso(flight.departureAt, flightMinutes);
    const planeSeg = rawSegments[flightIndex] || {
      from: { name: "Aéroport", coords: { lat: 0, lng: 0 } },
      to: { name: "Aéroport", coords: { lat: 0, lng: 0 } },
      mode: "plane" as const,
      coordinates: [],
      distanceKm: option.distanceKm,
      durationMinutes: flightMinutes,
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
  const validDate = toLocalIso(date);
  const baseDay = validDate ? dateOnly(validDate) : localIsoDate(new Date());
  const withSeconds = (time: string) => (time.length === 5 ? `${time}:00` : time);
  let startTime: string;

  if (isReturn) {
    const time = isClockTime(leaveAfter) ? leaveAfter : DEFAULT_RETURN_TIME;
    startTime = `${baseDay}T${withSeconds(time)}`;
  } else if (isClockTime(arriveBy)) {
    const arrTime = `${baseDay}T${withSeconds(arriveBy)}`;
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
  const validDate = toLocalIso(params.date);
  const departureDate = departureTime ? dateOnly(departureTime) : validDate ? dateOnly(validDate) : undefined;
  const totalWaitMinutes = segments.reduce((sum, s) => sum + (s.waitTimeMinutes || 0), 0);

  return {
    departureTime,
    arrivalTime,
    departureDate,
    segments,
    totalWaitMinutes,
  };
}

