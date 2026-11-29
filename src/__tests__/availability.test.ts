import { describe, expect, it } from "vitest";
import type { HotelMapItem, PriceQuote, RouteOption, RouteSegment, TransportMode } from "@/src/types";
import { availabilityConfig } from "@/src/config/availability";
import { bookableHotels, hotelAvailability, isFreshCheck, optionAvailability, partnerNames } from "@/src/utils/availability";
import { combineQuotes, aggregateModeQuotes } from "@/src/utils/algorithms/price";
import { pickHotel } from "@/src/utils/algorithms/recommend";

const NOW = Date.parse("2026-11-29T12:00:00Z");
const fresh = new Date(NOW - 10 * 60 * 1000).toISOString();
const old = new Date(NOW - availabilityConfig.maxAgeMs - 1000).toISOString();

function seg(mode: TransportMode, km: number, label?: string): RouteSegment {
  return { from: { name: "A", coords: { lat: 0, lng: 0 } }, to: { name: "B", coords: { lat: 1, lng: 1 } }, mode, coordinates: [], distanceKm: km, durationMinutes: 60, label };
}

function option(mode: TransportMode, segments: RouteSegment[], quote?: PriceQuote): RouteOption {
  const km = segments.reduce((s, x) => s + x.distanceKm, 0);
  return { id: mode, mode, durationMin: 120, distanceKm: km, price: 40, quote, route: { segments, totalDistanceKm: km, totalDurationMinutes: 120, isMultimodal: segments.length > 1 } };
}

function hotel(id: string, extra: Partial<HotelMapItem> = {}): HotelMapItem {
  return { id, name: id, locationName: "", coords: { lat: 48.85, lng: 2.35 }, source: "liteapi", ...extra };
}

describe("isFreshCheck", () => {
  it("accepts a recent check and refuses old, missing or invalid ones", () => {
    expect(isFreshCheck(fresh, NOW)).toBe(true);
    expect(isFreshCheck(old, NOW)).toBe(false);
    expect(isFreshCheck(undefined, NOW)).toBe(false);
    expect(isFreshCheck("not a date", NOW)).toBe(false);
    expect(isFreshCheck(new Date(NOW + 60 * 60 * 1000).toISOString(), NOW)).toBe(false);
  });
});

describe("hotelAvailability", () => {
  it("is available only with a rate checked recently", () => {
    expect(hotelAvailability(hotel("a", { pricePerNight: 90, availabilityCheckedAt: fresh }), NOW)).toBe("available");
    expect(hotelAvailability(hotel("b", { pricePerNight: 90, availabilityCheckedAt: old }), NOW)).toBe("confirm");
    expect(hotelAvailability(hotel("c", { availabilityCheckedAt: fresh }), NOW)).toBe("confirm");
    expect(hotelAvailability(hotel("d", { source: "overpass" }), NOW)).toBe("confirm");
  });
});

describe("bookableHotels", () => {
  it("drops rate-less hotels once live rates answered", () => {
    const list = [hotel("a", { pricePerNight: 90, availabilityCheckedAt: fresh }), hotel("b")];
    expect(bookableHotels(list, NOW).map((h) => h.id)).toEqual(["a"]);
  });

  it("keeps every hotel when nothing was checked (fallback sources)", () => {
    const list = [hotel("a"), hotel("b", { source: "overpass" })];
    expect(bookableHotels(list, NOW)).toEqual(list);
  });
});

describe("pickHotel", () => {
  it("prefers a hotel confirmed available over a closer one with a stale rate", () => {
    const near = hotel("near", { pricePerNight: 80, availabilityCheckedAt: "2020-01-01T00:00:00Z", coords: { lat: 48.8501, lng: 2.3501 } });
    const far = hotel("far", { pricePerNight: 90, availabilityCheckedAt: new Date().toISOString(), coords: { lat: 48.855, lng: 2.355 } });
    expect(pickHotel([near, far], { lat: 48.85, lng: 2.35 }, "fast")?.id).toBe("far");
  });
});

describe("optionAvailability", () => {
  const train = [seg("train", 400)];

  it("needs every ticketed span to come from a seller checked recently", () => {
    expect(optionAvailability(option("train", train, { amount: 40, source: "live", provider: "Trainline", availabilityCheckedAt: fresh }), NOW)).toBe("available");
    expect(optionAvailability(option("train", train, { amount: 40, source: "tariff", provider: "SNCF" }), NOW)).toBe("confirm");
    expect(optionAvailability(option("plane", [seg("plane", 700)], { amount: 80, source: "live", provider: "Aviasales" }), NOW)).toBe("confirm");
    expect(optionAvailability(option("train", train), NOW)).toBe("confirm");
  });

  it("has nothing to confirm for a car trip", () => {
    expect(optionAvailability(option("car", [seg("car", 300)]), NOW)).toBe("none");
  });

  it("keeps the oldest check when spans are combined, and none if one span is unchecked", () => {
    const o = option("train", [seg("train", 300), seg("bus", 5), seg("bus", 120, "FlixBus")]);
    const train: PriceQuote = { amount: 40, source: "live", provider: "Trainline", availabilityCheckedAt: fresh };
    const bus: PriceQuote = { amount: 10, source: "live", provider: "FlixBus", availabilityCheckedAt: old };
    expect(combineQuotes(o, [train, bus], 1.8).availabilityCheckedAt).toBe(old);
    expect(combineQuotes(o, [train, null], 1.8).availabilityCheckedAt).toBeUndefined();
    expect(aggregateModeQuotes(o, [train, bus]).train?.availabilityCheckedAt).toBe(fresh);
  });
});

describe("partnerNames", () => {
  it("lists each partner once", () => {
    expect(partnerNames(["Trainline", "Kayak", "Trainline", undefined])).toBe("Trainline / Kayak");
  });
});
