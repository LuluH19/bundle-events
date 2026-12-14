import { describe, it, expect } from "vitest";
import { emptySnapshot, type BundleSnapshot, type HotelMapItem, type RouteOption } from "@/src/types";
import { bundleBookingKeys, bundleBookingStatus } from "@/src/utils/account";

const option = { id: "o" } as RouteOption;
const hotel = { id: "h", name: "Hôtel" } as HotelMapItem;

function trip(over: Partial<BundleSnapshot> = {}): BundleSnapshot {
  return { ...emptySnapshot(), roundTrip: true, outboundOption: option, returnOption: option, selectedHotel: hotel, ...over };
}

describe("bundleBookingKeys", () => {
  it("lists the outbound, the hotel and the return of a stay", () => {
    expect(bundleBookingKeys(trip())).toEqual(["outbound", "hotel", "return"]);
  });

  it("skips the return of a one-way trip and the hotel of a day trip", () => {
    expect(bundleBookingKeys(trip({ roundTrip: false }))).toEqual(["outbound", "hotel"]);
    expect(bundleBookingKeys(trip({ selectedHotel: null }))).toEqual(["outbound", "return"]);
  });
});

describe("bundleBookingStatus", () => {
  it("is booked only when every item is marked Réservé", () => {
    expect(bundleBookingStatus(trip({ booked: { outbound: true, hotel: true, return: true } }))).toBe("booked");
    expect(bundleBookingStatus(trip({ booked: { outbound: true, return: true } }))).toBe("partial");
  });

  it("ignores a booked flag left on an item the trip no longer has", () => {
    expect(bundleBookingStatus(trip({ selectedHotel: null, booked: { outbound: true, hotel: true, return: true } }))).toBe("booked");
    expect(bundleBookingStatus(trip({ roundTrip: false, booked: { return: true } }))).toBe("none");
  });

  it("is none for an old trip without booked states", () => {
    expect(bundleBookingStatus(trip())).toBe("none");
  });

  it("is never booked without anything to book", () => {
    expect(bundleBookingStatus(emptySnapshot())).toBe("none");
  });
});
