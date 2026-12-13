"use client";

import { useEffect, useEffectEvent, useReducer, useRef, useState, type RefObject } from "react";
import type {
  BookedState, BookingKey, BundleSnapshot, FlightInfo, Location, RouteOption, Step, TrainJourney, TripPreference,
} from "@/src/types";
import { captureEvent } from "@/src/lib/consent";
import { outboundSearch, returnSearch } from "@/src/utils/date";
import { followPreference, pickOption } from "@/src/utils/algorithms/recommend";
import type { TripCache } from "@/src/utils/trip-cache";

type Direction = "outbound" | "return";

interface RouteParams {
  uuid?: string;
  cached: TripCache | null;
  step: Step;
  departure: Location | null;
  venue: Location | null;
  checkin: string;
  returnDate: string;
  arriveBy: string;
  leaveAfter: string;
  dayTrip: boolean;
  preference: TripPreference | null;
  booked: BookedState;
  onManualChoice: (key: Direction) => void;
}

function clearQuotes(options: RouteOption[]) {
  return options.map((o) => {
    const next = { ...o };
    delete next.quote;
    delete next.modeQuotes;
    return next;
  });
}

function searchWindow(direction: Direction, date: string, time: string, dayTrip: boolean, minTime: string) {
  return direction === "outbound"
    ? outboundSearch(date, time || undefined, new Date())
    : returnSearch(date, time || undefined, new Date(), dayTrip ? minTime || undefined : undefined, dayTrip);
}

function useRouteLeg(direction: Direction, params: RouteParams, optionsKey: RefObject<string>, optionsLoading: boolean) {
  const { cached, departure, venue, preference, booked, onManualChoice } = params;
  const outbound = direction === "outbound";
  const from = outbound ? departure : venue;
  const to = outbound ? venue : departure;
  const date = outbound ? params.checkin : params.returnDate;
  const time = outbound ? params.arriveBy : params.leaveAfter;
  const dayTrip = !outbound && params.dayTrip;
  const minTime = outbound ? "" : params.arriveBy;
  const enabled = params.step !== "home" && !!date;

  const [options, setOptions] = useState<RouteOption[]>((outbound ? cached?.outboundOptions : cached?.returnOptions) ?? []);
  const initialOption = outbound ? cached?.snapshot.outboundOption : cached?.snapshot.returnOption;
  const [selectedId, setSelectedId] = useState(cached?.pendingRouteIds?.[direction] ?? initialOption?.id ?? null);
  const [trains, setTrains] = useState<TrainJourney[]>((outbound ? cached?.outboundTrains : cached?.returnTrains) ?? []);
  const [flights, setFlights] = useState<FlightInfo[]>((outbound ? cached?.outboundFlights : cached?.returnFlights) ?? []);
  const [pricesLoading, setPricesLoading] = useState(false);
  const timesKey = useRef((outbound ? cached?.outTimesKey : cached?.retTimesKey) ?? "");
  const pricesKey = useRef((outbound ? cached?.outPricesKey : cached?.retPricesKey) ?? "");
  const selected = options.find((o) => o.id === selectedId) ?? null;
  const pendingId = selected ? undefined : selectedId ?? undefined;
  const needTrain = selected?.route.segments.some((s) => s.mode === "train");
  const needPlane = selected?.mode === "plane";
  const optionId = selected?.id;
  const [timesRevision, invalidateTimes] = useReducer((revision: number) => revision + 1, 0);

  useEffect(() => {
    if (!enabled || !from || !to || optionId === undefined || (!needTrain && !needPlane)) return;
    const key = outbound ? `${optionId}|${date}|${time}` : `${optionId}|${date}|${time}|${dayTrip ? minTime : ""}`;
    if (timesKey.current === key) return;
    let cancelled = false;
    const search = searchWindow(direction, date, time, dayTrip, minTime);
    import("@/src/services/travel")
      .then(({ fetchTrainInfo, fetchFlightInfo }) => {
        if (cancelled) return;
        const jobs: Promise<unknown>[] = [];
        if (needTrain && search) {
          jobs.push(fetchTrainInfo(from.coords, to.coords, search.iso, search.represents).then((j) => !cancelled && setTrains(j)));
        }
        if (needPlane) {
          jobs.push(fetchFlightInfo(from.coords, to.coords, date).then((f) => !cancelled && setFlights(f)));
        }
        return Promise.all(jobs);
      })
      .then(() => {
        if (!cancelled) timesKey.current = key;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [enabled, from, to, optionId, needTrain, needPlane, outbound, direction, date, time, dayTrip, minTime, timesRevision]);

  function select(id: string | null) {
    timesKey.current = "";
    setSelectedId(id);
    setTrains([]);
    setFlights([]);
  }

  const applyQuotes = useEffectEvent((quoted: RouteOption[]) => {
    setOptions(quoted);
    if (!preference || booked[direction]) return;
    const next = followPreference(quoted, selectedId, preference);
    if (next && next !== selectedId) select(next);
  });

  const currentOptions = useEffectEvent(() => options);
  useEffect(() => {
    if (!enabled || !options.length) return;
    const search = searchWindow(direction, date, time, dayTrip, minTime);
    if (!search) return;
    const key = `${optionsKey.current}|${search.iso}|${search.represents}`;
    const list = currentOptions();
    if (pricesKey.current === key && list.every((o) => o.quote)) return;
    let cancelled = false;
    setPricesLoading(true);
    import("@/src/services/prices")
      .then(({ quoteOptions }) => cancelled ? null : quoteOptions(list, search))
      .then((quoted) => {
        if (cancelled || !quoted) return;
        pricesKey.current = key;
        applyQuotes(quoted);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setPricesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, direction, date, time, dayTrip, minTime, optionsKey, options.length, optionsLoading]);

  function receive(list: RouteOption[]) {
    if (pendingId && !list.length) return;
    setOptions(list);
    setSelectedId((prev) => prev && list.some((o) => o.id === prev) ? prev : pickOption(list, preference ?? "fast")?.id ?? null);
  }

  function restore(option: RouteOption | null) {
    setOptions(option && Array.isArray(option.route?.segments) ? [option] : []);
    setSelectedId(option?.id ?? null);
  }

  function reset() {
    pricesKey.current = "";
    setOptions([]);
    select(null);
    setPricesLoading(false);
  }

  function changeDates(timesChanged: boolean) {
    setTrains([]);
    if (timesChanged) {
      invalidateTimes();
      timesKey.current = "";
      pricesKey.current = "";
      setOptions(clearQuotes);
    }
  }

  function applyPreference(p: TripPreference) {
    const next = pickOption(options, p);
    if (!next || next.id === selectedId) return false;
    select(next.id);
    return true;
  }

  function choose(id: string) {
    if (id === selectedId) return;
    captureEvent("travel_option_selected", { direction, transport_mode: options.find((o) => o.id === id)?.mode });
    select(id);
    onManualChoice(direction);
  }

  return {
    options, selected, selectedId, pendingId, trains, flights, pricesLoading, timesKey, pricesKey,
    receive, restore, reset, changeDates, applyPreference, choose,
  };
}

export function useRouteOptions(params: RouteParams) {
  const { departure, venue, cached, uuid } = params;
  const [optionsLoading, setOptionsLoading] = useState(!!uuid && !cached?.optionsKey);
  const optionsKey = useRef(cached?.optionsKey ?? "");
  const out = useRouteLeg("outbound", params, optionsKey, optionsLoading);
  const back = useRouteLeg("return", params, optionsKey, optionsLoading);
  const pricesLoading = out.pricesLoading || back.pricesLoading;
  const pendingRouteIds = out.pendingId || back.pendingId
    ? { outbound: out.pendingId, return: back.pendingId }
    : undefined;

  const receive = useEffectEvent(([outbound, returning]: RouteOption[][]) => {
    out.receive(outbound);
    back.receive(returning);
  });

  useEffect(() => {
    if (!departure || !venue) return;
    const key = `${departure.coords.lat},${departure.coords.lng}|${venue.coords.lat},${venue.coords.lng}`;
    if (optionsKey.current === key) return;
    let cancelled = false;
    import("@/src/services/travel")
      .then(({ computeOptions }) => {
        if (cancelled) return;
        const start = { name: departure.name, coords: departure.coords };
        const end = { name: venue.name, coords: venue.coords };
        return Promise.all([computeOptions(start, end), computeOptions(end, start)]);
      })
      .then((options) => {
        if (cancelled || !options) return;
        optionsKey.current = key;
        receive(options);
      })
      .catch(() => {})
      .finally(() => !cancelled && setOptionsLoading(false));
    return () => {
      cancelled = true;
    };
  }, [departure, venue]);

  function restore(snapshot: BundleSnapshot) {
    out.restore(snapshot.outboundOption);
    back.restore(snapshot.returnOption);
    setOptionsLoading(!!(snapshot.departure && snapshot.venue));
  }

  function reset(ready: boolean) {
    optionsKey.current = "";
    out.reset();
    back.reset();
    if (ready) setOptionsLoading(true);
  }

  function applyPreference(p: TripPreference) {
    const changed: BookingKey[] = [];
    if (out.applyPreference(p)) changed.push("outbound");
    if (back.applyPreference(p)) changed.push("return");
    return changed;
  }

  function changeDates(timesChanged: boolean) {
    out.changeDates(timesChanged);
    back.changeDates(timesChanged);
  }

  return {
    reset, restore, applyPreference, changeDates, pendingRouteIds,
    loadFailed: () => setOptionsLoading(false),
    summary: {
      outbound: out.selected, ret: back.selected, optionsLoading, pricesLoading,
      outboundTrains: out.trains, returnTrains: back.trains,
      outboundFlights: out.flights, returnFlights: back.flights,
    },
    panel: {
      outboundOptions: out.options, returnOptions: back.options, optionsLoading, pricesLoading,
      selectedOutboundId: out.selectedId, selectedReturnId: back.selectedId,
      onSelectOutbound: out.choose, onSelectReturn: back.choose,
    },
    getCache: () => ({
      outboundOptions: out.options, returnOptions: back.options, optionsKey: pendingRouteIds ? "" : optionsKey.current,
      outboundTrains: out.trains, returnTrains: back.trains,
      outboundFlights: out.flights, returnFlights: back.flights,
      outTimesKey: out.timesKey.current, retTimesKey: back.timesKey.current,
      outPricesKey: out.pricesKey.current, retPricesKey: back.pricesKey.current,
    }),
  };
}
