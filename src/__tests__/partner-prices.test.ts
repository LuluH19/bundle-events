import { describe, it, expect } from "vitest";
import { flixbusSearchUrl } from "@/src/lib/flixbus";
import { publicRateAmount } from "@/src/adapters/hotels/liteapi.adapter";
import { planeEstimate } from "@/src/utils/algorithms/price";
import { getHotelBookingLink } from "@/src/utils/booking";
import { priceEstimate } from "@/src/utils/travel";

// #139: the price and page we send travellers to must match what they see on our site.

describe("flixbusSearchUrl", () => {
  it("opens the French shop, in euros, without a currency override", () => {
    const url = new URL(flixbusSearchUrl("lille-id", "toulouse-id", "2026-12-12"));
    expect(url.origin).toBe("https://shop.flixbus.fr");
    expect(url.pathname).toBe("/search");
    expect(url.searchParams.get("departureCity")).toBe("lille-id");
    expect(url.searchParams.get("arrivalCity")).toBe("toulouse-id");
    expect(url.searchParams.get("rideDate")).toBe("12.12.2026");
    expect(url.searchParams.get("adult")).toBe("1");
    expect(url.searchParams.get("_locale")).toBe("fr");
    expect(url.searchParams.has("backRideDate")).toBe(false);
  });

  it("uses backRideDate for a round trip (the shop ignores returnDate)", () => {
    const url = new URL(flixbusSearchUrl("a", "b", "2026-12-12", "2026-12-13T18:00"));
    expect(url.searchParams.get("backRideDate")).toBe("13.12.2026");
    expect(url.searchParams.has("returnDate")).toBe(false);
  });
});

describe("publicRateAmount", () => {
  it("takes the suggested selling price and adds the taxes paid at the hotel", () => {
    const pub = publicRateAmount({
      retailRate: {
        total: [{ amount: 65.69, currency: "EUR" }],
        suggestedSellingPrice: [{ amount: 71.28, currency: "EUR" }],
        taxesAndFees: [
          { included: true, amount: 5.64, currency: "EUR" },
          { included: false, amount: 3.52, currency: "EUR" },
        ],
      },
    });
    expect(pub?.amount).toBeCloseTo(74.8, 2);
    expect(pub?.currency).toBe("EUR");
  });

  it("keeps the net price when the suggested price is missing or lower", () => {
    expect(publicRateAmount({ retailRate: { total: [{ amount: 100, currency: "EUR" }] } })?.amount).toBe(100);
    expect(
      publicRateAmount({
        retailRate: { total: [{ amount: 100, currency: "EUR" }], suggestedSellingPrice: [{ amount: 90, currency: "EUR" }], taxesAndFees: null },
      })?.amount
    ).toBe(100);
  });

  it("ignores amounts in another currency and rates without a price", () => {
    expect(
      publicRateAmount({
        retailRate: {
          total: [{ amount: 100, currency: "EUR" }],
          suggestedSellingPrice: [{ amount: 150, currency: "USD" }],
          taxesAndFees: [{ included: false, amount: 4, currency: "USD" }],
        },
      })?.amount
    ).toBe(100);
    expect(publicRateAmount({ retailRate: { total: [] } })).toBeNull();
    expect(publicRateAmount(undefined)).toBeNull();
  });
});

describe("getHotelBookingLink", () => {
  it("opens Booking.com for the travellers the hotel was priced for", () => {
    const url = new URL(getHotelBookingLink({ name: "Hotel", locationName: "Rue X, Lille" }, "2026-12-11", "2026-12-12").href);
    expect(url.searchParams.get("group_adults")).toBe("1");
  });
});

describe("planeEstimate", () => {
  const now = new Date("2026-12-11T10:00:00");

  it("widens the range when the departure is near", () => {
    const base = priceEstimate("plane", 700);
    const sameDay = planeEstimate(700, "2026-12-11T21:50", now);
    const nextWeek = planeEstimate(700, "2026-12-18T10:00", now);
    const later = planeEstimate(700, "2027-02-11T10:00", now);
    expect(sameDay).toEqual({ amount: base, max: base * 5, source: "estimate" });
    expect(nextWeek.max).toBe(base * 3);
    expect(later.max).toBe(base * 2);
  });

  it("covers the same-day fare that was sold far above the estimate", () => {
    // Lille - Toulouse on the day: ≈ 125 € estimated, 616 € on Kayak.
    const q = planeEstimate(700, "2026-12-11T21:50", now);
    expect(q.amount).toBeLessThan(616);
    expect(q.max).toBeGreaterThanOrEqual(616);
  });

  it("falls back to the widest-date rule on an invalid date", () => {
    const base = priceEstimate("plane", 700);
    expect(planeEstimate(700, "not-a-date", now).max).toBe(base * 2);
  });
});
