// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouteOptions } from "@/src/hooks/useRouteOptions";
import { useBundlePersistence } from "@/src/hooks/useBundlePersistence";
import { captureEvent } from "@/src/lib/consent";
import { createBundle, fetchBundle, updateBundle } from "@/src/services/bundles";
import { computeOptions, fetchFlightInfo, fetchTrainInfo } from "@/src/services/travel";
import { quoteOptions } from "@/src/services/prices";
import { emptySnapshot, type Location, type RouteOption, type TripSummary } from "@/src/types";
import { readTripCache, type TripCache } from "@/src/utils/trip-cache";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/src/lib/consent", () => ({ captureEvent: vi.fn() }));
vi.mock("@/src/services/bundles", () => ({ createBundle: vi.fn(), fetchBundle: vi.fn(), updateBundle: vi.fn() }));
vi.mock("@/src/services/travel", () => ({ computeOptions: vi.fn(), fetchFlightInfo: vi.fn(), fetchTrainInfo: vi.fn() }));
vi.mock("@/src/services/prices", () => ({ quoteOptions: vi.fn() }));

const departure: Location = { id: "dep", name: "Lyon", type: "departure", coords: { lat: 45, lng: 4 } };
const venue: Location = { id: "hall", name: "Paris", type: "venue", coords: { lat: 48, lng: 2 } };
const checkin = "2099-05-01";
const train: RouteOption = {
  id: "train", mode: "train", price: 40, durationMin: 120, distanceKm: 400,
  route: {
    totalDistanceKm: 400, totalDurationMinutes: 120, isMultimodal: false,
    segments: [{ from: departure, to: venue, mode: "train", distanceKm: 400, durationMinutes: 120, coordinates: [] }],
  },
};
const plane: RouteOption = {
  ...train, id: "plane", mode: "plane", price: 80, route: { ...train.route, segments: [] },
};
const snapshot = {
  ...emptySnapshot(), departure, venue, checkin, checkout: checkin, outboundOption: train, returnOption: plane,
};
const cacheData = {
  outboundOptions: [train, plane], returnOptions: [plane, train],
  optionsKey: "45,4|48,2", hotelResults: [], hotelsKey: "", outTimesKey: "", retTimesKey: "",
  outboundTrains: [], returnTrains: [], outboundFlights: [], returnFlights: [],
};

const cached: TripCache = { uuid: "saved", snapshot, ...cacheData };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(updateBundle).mockResolvedValue(undefined);
  vi.mocked(fetchTrainInfo).mockResolvedValue([]);
  vi.mocked(fetchFlightInfo).mockResolvedValue([]);
  vi.mocked(quoteOptions).mockImplementation(async (options) => options);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useRouteOptions", () => {
  const params: Parameters<typeof useRouteOptions>[0] = {
    uuid: cached.uuid, cached, departure, venue, checkin, returnDate: checkin, dayTrip: true,
    step: "trip", arriveBy: "19:00", leaveAfter: "17:00", preference: "cheap", booked: {}, onManualChoice: vi.fn(),
  };
  const settle = () => act(async () => { await vi.dynamicImportSettled(); });

  it("computes both directions once in Strict Mode and defers prices and schedules on home", async () => {
    vi.mocked(computeOptions).mockResolvedValueOnce([train]).mockResolvedValueOnce([plane]);
    const { result } = renderHook(() => useRouteOptions({ ...params, cached: null, step: "home" }), { reactStrictMode: true });
    await settle();
    expect(computeOptions).toHaveBeenCalledTimes(2);
    expect(result.current.summary).toMatchObject({ outbound: train, ret: plane, optionsLoading: false });
    expect(result.current.getCache().optionsKey).toBe(cached.optionsKey);
    expect(quoteOptions).not.toHaveBeenCalled();
    expect(fetchTrainInfo).not.toHaveBeenCalled();
  });

  it("prices each direction separately, respects same-day bounds and a booking made in flight", async () => {
    const outbound = Promise.withResolvers<RouteOption[]>();
    const returning = Promise.withResolvers<RouteOption[]>();
    vi.mocked(quoteOptions).mockReturnValueOnce(outbound.promise).mockReturnValueOnce(returning.promise);
    const { result, rerender } = renderHook(useRouteOptions, { initialProps: params, reactStrictMode: true });
    await settle();
    expect(computeOptions).not.toHaveBeenCalled();
    expect(quoteOptions).toHaveBeenCalledTimes(2);
    expect(quoteOptions).toHaveBeenCalledWith(cached.outboundOptions, { iso: checkin + "T19:00", represents: "arrival" });
    expect(quoteOptions).toHaveBeenCalledWith(cached.returnOptions, { iso: checkin + "T19:00", represents: "departure" });
    expect(fetchTrainInfo).toHaveBeenCalledWith(departure.coords, venue.coords, checkin + "T19:00", "arrival", expect.objectContaining({ mode: "train" }));
    expect(fetchFlightInfo).toHaveBeenCalledWith(venue.coords, departure.coords, checkin, expect.objectContaining({ mode: "plane" }), expect.anything());
    rerender({ ...params, booked: { return: true } });
    await act(async () => {
      outbound.resolve([train, { ...plane, price: 15 }]);
      returning.resolve([plane, train]);
    });
    await settle();
    expect(result.current.summary.outbound?.price).toBe(15);
    expect(result.current.summary.ret).toEqual(plane);
    expect(result.current.summary.pricesLoading).toBe(false);
    expect(quoteOptions).toHaveBeenCalledTimes(2);
    expect(result.current.getCache().retPricesKey).toBe("45,4|48,2|2099-05-01T19:00|departure");
  });

  it("keeps a manual pick while prices load and never requests a one-way return", async () => {
    const pending = Promise.withResolvers<RouteOption[]>();
    vi.mocked(quoteOptions).mockReturnValueOnce(pending.promise);
    const initial = { ...params, returnDate: "", dayTrip: false };
    const { result, rerender } = renderHook(useRouteOptions, { initialProps: initial });
    await settle();
    act(() => result.current.panel.onSelectOutbound("plane"));
    rerender({ ...initial, preference: null });
    await act(async () => pending.resolve([train, plane]));
    await settle();
    expect(result.current.summary.outbound).toEqual(plane);
    expect(quoteOptions).toHaveBeenCalledTimes(1);
    expect(captureEvent).toHaveBeenCalledExactlyOnceWith("travel_option_selected", { direction: "outbound", transport_mode: "plane" });
    expect(params.onManualChoice).toHaveBeenCalledWith("outbound");
  });

  it("refreshes cleared outbound trains even when only the return time changed", async () => {
    const journey = { departureAt: "10:00", arrivalAt: "12:00", transfers: 0, trains: [] };
    vi.mocked(fetchTrainInfo).mockResolvedValue([journey]);
    const { result, rerender } = renderHook(useRouteOptions, { initialProps: { ...params, preference: null } });
    await settle();
    act(() => {
      result.current.changeDates(true);
      rerender({ ...params, preference: null, leaveAfter: "20:00" });
    });
    await settle();
    expect(result.current.summary.outboundTrains).toEqual([journey]);
    expect(fetchTrainInfo).toHaveBeenCalledTimes(2);
  });
});

describe("useBundlePersistence", () => {
  const trip: TripSummary = {
    departure, venue, checkin, returnDate: checkin, stayCheckout: "2099-05-02", dateLabel: "",
    roundTrip: true, sameDay: true, withHotel: false, nights: 1, outbound: train, ret: plane, hotel: null,
    preference: null, total: { outbound: 40, ret: 80, hotel: 0, total: 120, allLive: false },
    outboundTrains: [], returnTrains: [], outboundFlights: [], returnFlights: [],
    optionsLoading: false, pricesLoading: false, hotelLoading: false, hotelError: "",
  };
  const params: Parameters<typeof useBundlePersistence>[0] = {
    uuid: cached.uuid, cached: null, step: "trip", trip, checkout: checkin, booked: {}, hotelOptIn: false,
    venueMetaRef: { current: null }, onRestore: vi.fn(), onLoadFailed: vi.fn(),
    getCache: () => ({ ...cacheData, optionsKey: "ready" }),
  };

  beforeEach(() => { vi.useFakeTimers(); });

  it("hydrates a legacy UUID once and debounces only snapshot changes", async () => {
    vi.mocked(fetchBundle).mockResolvedValue({ uuid: cached.uuid, data: snapshot, created_at: "", updated_at: "" });
    const { result, rerender } = renderHook(useBundlePersistence, { initialProps: params, reactStrictMode: true });
    await act(async () => {});
    expect(result.current.hydrated).toBe(true);
    expect(fetchBundle).toHaveBeenCalledTimes(1);
    expect(params.onRestore).toHaveBeenCalledWith(snapshot);
    expect(captureEvent).toHaveBeenCalledExactlyOnceWith("bundle_opened", { step: "trip", round_trip: true });
    act(() => vi.advanceTimersByTime(500));
    const booked = { outbound: true };
    rerender({ ...params, booked });
    act(() => vi.advanceTimersByTime(599));
    expect(updateBundle).not.toHaveBeenCalled();
    rerender({ ...params, booked, trip: { ...trip, pricesLoading: true } });
    act(() => vi.advanceTimersByTime(1));
    expect(updateBundle).toHaveBeenCalledExactlyOnceWith("saved", { ...snapshot, preference: null, hotelOptIn: false, booked });
  });

  it("never overwrites a failed load, even when navigating", async () => {
    vi.mocked(fetchBundle).mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useBundlePersistence(params));
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(params.onLoadFailed).toHaveBeenCalledOnce();
    expect(result.current.hydrated).toBe(true);
    act(() => result.current.go("home"));
    expect(router.push).toHaveBeenCalledWith("/saved");
    expect(updateBundle).not.toHaveBeenCalled();
  });

  it("flushes a cache hit before navigating without logging a second open", () => {
    const { result } = renderHook(() => useBundlePersistence({ ...params, cached }));
    act(() => result.current.go("book"));
    expect(fetchBundle).not.toHaveBeenCalled();
    expect(updateBundle).toHaveBeenCalledBefore(router.push);
    expect(router.push).toHaveBeenCalledWith("/saved/reserver");
    expect(captureEvent).toHaveBeenCalledExactlyOnceWith("book_step_opened", { round_trip: true, with_hotel: false });
  });

  it("remembers the latest results and keys together when creation finishes", async () => {
    const pending = Promise.withResolvers<string>();
    vi.mocked(createBundle).mockReturnValue(pending.promise);
    const initial = { ...params, uuid: undefined, step: "home" as const };
    const { result, rerender } = renderHook(useBundlePersistence, { initialProps: initial });
    act(() => { void result.current.handleCompose(); });
    const hotel = { id: "h", name: "Hôtel", locationName: "Paris", coords: venue.coords };
    rerender({
      ...initial, trip: { ...trip, hotel, withHotel: true }, hotelOptIn: true,
      getCache: () => ({ ...cacheData, hotelsKey: "complete", hotelResults: [hotel] }),
    });
    await act(async () => pending.resolve("new"));
    expect(readTripCache("new")).toMatchObject({
      hotelsKey: "complete", hotelResults: [hotel], snapshot: { selectedHotel: hotel, hotelOptIn: true },
    });
    expect(router.push).toHaveBeenCalledWith("/new/voyage");
  });
});
