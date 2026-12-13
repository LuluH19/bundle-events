// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDepartureSearch } from "@/src/hooks/useDepartureSearch";
import { useVenueSearch } from "@/src/hooks/useVenueSearch";
import { useHotelSearch } from "@/src/hooks/useHotelSearch";
import { captureEvent } from "@/src/lib/consent";
import { reverseGeocode, searchLocation } from "@/src/services/geocoding";
import { cachedAddressSearch, searchAddresses, searchEvents } from "@/src/services/events";
import { getCurrentCoords, isGeolocationGranted } from "@/src/utils/geolocation";
import { emptySnapshot, type GeocodingResult, type Location, type Venue } from "@/src/types";

vi.mock("@/src/lib/consent", () => ({ captureEvent: vi.fn() }));
vi.mock("@/src/hooks/useCurrentUser", () => ({ useSession: () => null }));
vi.mock("@/src/services/geocoding", () => ({ searchLocation: vi.fn(), reverseGeocode: vi.fn() }));
vi.mock("@/src/utils/geolocation", () => ({ isGeolocationGranted: vi.fn(), getCurrentCoords: vi.fn() }));
vi.mock("@/src/services/events", () => ({
  cachedAddressSearch: vi.fn(), cachedEventSearch: vi.fn(), searchAddresses: vi.fn(), searchEvents: vi.fn(),
}));

const coords = { lat: 48, lng: 2 };
const venue: Location = { id: "tm-1", name: "Concert", coords, type: "venue" };
const event: Venue = { ...venue, city: "Paris", address: "Rue du Parc", startDate: "2099-05-01", startTime: "19:00" };
const hotel = { id: "near", name: "Hôtel", locationName: "Paris", coords, pricePerNight: 120 };
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  vi.mocked(isGeolocationGranted).mockResolvedValue(false);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useDepartureSearch", () => {
  it("debounces input and ignores a late result after the next search", async () => {
    const first = Promise.withResolvers<GeocodingResult[]>();
    const lyon = { displayName: "Lyon, France", coords, address: "Lyon" };
    vi.mocked(searchLocation).mockReturnValueOnce(first.promise).mockResolvedValueOnce([{ ...lyon, type: "city" }]);
    const change = vi.fn();
    const { result } = renderHook(() => useDepartureSearch(true, null, change));
    act(() => result.current.fields.setDepSearch("Paris"));
    await tick(149);
    expect(searchLocation).not.toHaveBeenCalled();
    await tick(1);
    act(() => result.current.fields.setDepSearch("Lyon"));
    await tick(150);
    await act(async () => first.resolve([]));
    expect(result.current.fields.depResults).toEqual([lyon]);
    expect(result.current.searching).toBe(false);
    act(() => result.current.fields.onPickDeparture(lyon));
    expect(change).toHaveBeenCalledWith(expect.objectContaining({ name: "Lyon", type: "departure", coords }));
    expect(captureEvent).toHaveBeenCalledWith("departure_selected", { source: "search" });
  });

  it("still autofills an empty departure once loading has finished", async () => {
    vi.mocked(isGeolocationGranted).mockResolvedValue(true);
    vi.mocked(getCurrentCoords).mockResolvedValue(coords);
    vi.mocked(reverseGeocode).mockResolvedValue("Paris, France");
    const change = vi.fn();
    const { rerender } = renderHook((ready) => useDepartureSearch(ready, null, change), { initialProps: false });
    expect(isGeolocationGranted).not.toHaveBeenCalled();
    rerender(true);
    await tick(0);
    expect(change).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: "Paris", coords }));
    expect(captureEvent).toHaveBeenCalledExactlyOnceWith("departure_selected", { source: "geolocation_auto" });
  });

  it("does not override typed input when permission arrives late", async () => {
    const permission = Promise.withResolvers<boolean>();
    vi.mocked(isGeolocationGranted).mockReturnValue(permission.promise);
    vi.mocked(searchLocation).mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useDepartureSearch(true, null, vi.fn()), { reactStrictMode: true });
    act(() => result.current.fields.setDepSearch("Paris"));
    await act(async () => permission.resolve(true));
    await tick(150);
    expect(isGeolocationGranted).toHaveBeenCalledTimes(1);
    expect(result.current.searchFailed).toBe(true);
    expect(result.current.fields.geoError).toBe("");
    expect(result.current.fields.depResults).toEqual([]);
  });
});

describe("useVenueSearch", () => {
  it("aborts obsolete event requests and uses the address cache in manual mode", async () => {
    vi.mocked(searchEvents).mockResolvedValue([event]);
    vi.mocked(searchAddresses).mockResolvedValue([]);
    const { result } = renderHook(() => useVenueSearch("home", "id", vi.fn()));
    act(() => result.current.fields.setVenueSearch("co"));
    expect(result.current.fields.venueSearching).toBe(true);
    await tick(150);
    expect(result.current.fields.venueResults).toEqual([event]);
    act(() => result.current.fields.onVenueManual(true));
    expect(vi.mocked(searchEvents).mock.calls[0][1]?.aborted).toBe(true);
    vi.mocked(cachedAddressSearch).mockReturnValue([event]);
    act(() => result.current.fields.setVenueSearch("rue"));
    expect(result.current.fields.venueResults).toEqual([event]);
    expect(result.current.fields.venueSearching).toBe(false);
    await tick(200);
    expect(searchEvents).toHaveBeenCalledTimes(1);
    expect(searchAddresses).toHaveBeenCalledTimes(1);
  });

  it("only reports failure if every requested source failed", async () => {
    vi.mocked(searchEvents).mockResolvedValueOnce([event]).mockRejectedValueOnce(new Error("offline"));
    vi.mocked(searchAddresses).mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useVenueSearch("home", "id", vi.fn()));
    act(() => result.current.fields.setVenueSearch("concert"));
    await tick(150);
    expect(result.current.fields.venueResults).toEqual([event]);
    expect(result.current.searchFailed).toBe(false);
    act(() => result.current.fields.setVenueSearch("concerts"));
    await tick(150);
    expect(result.current.searchFailed).toBe(true);
    expect(result.current.fields.venueResults).toEqual([]);
  });

  it("prefills dates from a link and records one selection even in Strict Mode", () => {
    window.history.replaceState(null, "", "/?evenement=Concert&lat=48&lng=2&id=tm-1&ville=Paris&debut=2099-05-01&heure=19:00");
    const change = vi.fn();
    renderHook(() => useVenueSearch("home", undefined, change), { reactStrictMode: true });
    expect(location.search).toBe("");
    expect(change).toHaveBeenCalledWith(expect.objectContaining(venue), {
      checkin: "2099-05-01", checkout: "2099-05-02", arriveBy: "19:00", leaveAfter: "",
    });
    expect(captureEvent).toHaveBeenCalledExactlyOnceWith("venue_selected", {
      source: "events_page", city: "Paris", venue_provider: "ticketmaster", has_date: false,
    });
  });
});

describe("useHotelSearch", () => {
  const params = {
    cached: null, venue, checkin: "2099-05-01", checkout: "2099-05-01", roundTrip: true,
    onManualChoice: vi.fn(), onRemove: vi.fn(), preference: "fast" as const,
  };

  it("waits for opt-in, then uses the latest preference without restarting the search", async () => {
    const cheaper = { ...hotel, id: "cheap", coords: { lat: 48.01, lng: 2 }, pricePerNight: 80 };
    const pending = Promise.withResolvers<Response>();
    const fetchHotels = vi.fn().mockReturnValue(pending.promise);
    vi.stubGlobal("fetch", fetchHotels);
    const { result, rerender } = renderHook((p: "fast" | "cheap") => useHotelSearch({ ...params, preference: p }), {
      initialProps: "fast" as "fast" | "cheap",
    });
    await tick(500);
    expect(fetchHotels).not.toHaveBeenCalled();
    act(() => result.current.onAddHotel());
    expect(result.current.returnDate).toBe("2099-05-02");
    await tick(400);
    rerender("cheap");
    await act(async () => pending.resolve(Response.json([hotel, cheaper])));
    await tick(500);
    expect(fetchHotels).toHaveBeenCalledTimes(1);
    expect(result.current.selectedHotel).toEqual(cheaper);
    expect(result.current.getCache().hotelsKey).toBe("48,2|2099-05-01|2099-05-02");
    act(() => result.current.onRemoveHotel());
    expect(result.current.returnDate).toBe(params.checkout);
    expect(result.current.selectedHotel).toBeNull();
    expect(captureEvent).toHaveBeenLastCalledWith("hotel_opt_in", { enabled: false });
  });

  it("keeps a legacy same-day hotel and ignores a response after opting out", async () => {
    const pending = Promise.withResolvers<Response>();
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(pending.promise));
    const { result } = renderHook(() => useHotelSearch(params));
    act(() => result.current.restore({
      ...emptySnapshot(), checkin: params.checkin, checkout: params.checkout, venue, selectedHotel: hotel,
    }));
    expect(result.current.hotelOptIn).toBe(true);
    expect(result.current.selectedHotel).toEqual(hotel);
    await tick(400);
    act(() => result.current.onRemoveHotel());
    await act(async () => pending.resolve(Response.json([hotel])));
    expect(result.current.hotelLoading).toBe(false);
    expect(result.current.selectedHotel).toBeNull();
    expect(result.current.getCache()).toEqual({ hotelsKey: "", hotelResults: [] });
  });
});
