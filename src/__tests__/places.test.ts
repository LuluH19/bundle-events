import { describe, expect, it } from "vitest";
import { cityFromQuery, eventArriveBy, eventTripDates, looksLikeAddress, nearestCity } from "@/src/utils/places";
import { EVENT_CITIES } from "@/src/utils/constants/cities";

describe("looksLikeAddress", () => {
  it("spots house numbers, postcodes and street words", () => {
    expect(looksLikeAddress("56 boulevard Jean Jaurès")).toBe(true);
    expect(looksLikeAddress("91000")).toBe(true);
    expect(looksLikeAddress("rue de Rivoli")).toBe(true);
    expect(looksLikeAddress("Avenue Jean Jaurès Paris")).toBe(true);
    expect(looksLikeAddress("zenith de paris")).toBe(false);
    expect(looksLikeAddress("hellfest")).toBe(false);
  });
});

describe("nearestCity", () => {
  it("picks the closest event city within reach", () => {
    expect(nearestCity({ lat: 45.73, lng: 4.9 }, EVENT_CITIES)).toBe("Lyon");
    expect(nearestCity({ lat: 48.8, lng: 2.13 }, EVENT_CITIES)).toBe("Paris");
    expect(nearestCity({ lat: 45.78, lng: 3.08 }, EVENT_CITIES)).toBeNull();
  });
});

describe("eventTripDates", () => {
  const today = "2026-11-29";

  it("goes on the first day and comes back the next day", () => {
    expect(eventTripDates("2026-12-12", "2026-12-12", today)).toEqual({ checkin: "2026-12-12", checkout: "2026-12-13" });
    expect(eventTripDates("2026-12-12", undefined, today)).toEqual({ checkin: "2026-12-12", checkout: "2026-12-13" });
  });

  it("covers a short festival until its last day", () => {
    expect(eventTripDates("2027-07-02", "2027-07-05", today)).toEqual({ checkin: "2027-07-02", checkout: "2027-07-05" });
  });

  it("keeps a single night for long-running events", () => {
    expect(eventTripDates("2026-12-01", "2027-02-28", today)).toEqual({ checkin: "2026-12-01", checkout: "2026-12-02" });
  });

  it("starts today for an event already running and skips finished ones", () => {
    expect(eventTripDates("2026-11-20", "2026-11-30", today)).toEqual({ checkin: "2026-11-29", checkout: "2026-11-30" });
    expect(eventTripDates("2026-11-01", "2026-11-28", today)).toBeNull();
    expect(eventTripDates(undefined, undefined, today)).toBeNull();
  });
});

describe("cityFromQuery", () => {
  it("fixes a common typo in a known city name", () => {
    expect(cityFromQuery("Marseile")).toBe("Marseille");
    expect(cityFromQuery("bordeau")).toBe("Bordeaux");
    expect(cityFromQuery("Toulouze")).toBe("Toulouse");
    expect(cityFromQuery("  lyon ")).toBe("Lyon");
  });

  it("keeps any other query as typed", () => {
    expect(cityFromQuery("Olivia Rodrigo")).toBe("Olivia Rodrigo");
    expect(cityFromQuery("Lens")).toBe("Lens");
    expect(cityFromQuery("Nancy")).toBe("Nancy");
  });
});

describe("eventArriveBy", () => {
  const now = new Date(2026, 10, 29, 14, 20);

  it("arrives before the event starts on its first day", () => {
    expect(eventArriveBy("2026-12-12", "20:00", "2026-12-12", now)).toBe("20:00");
  });

  it("leaves the time empty without a start time or on another day", () => {
    expect(eventArriveBy("2026-12-12", undefined, "2026-12-12", now)).toBe("");
    expect(eventArriveBy("2026-11-20", "20:00", "2026-11-29", now)).toBe("");
  });

  it("skips a start time already past today", () => {
    expect(eventArriveBy("2026-11-29", "12:00", "2026-11-29", now)).toBe("");
    expect(eventArriveBy("2026-11-29", "20:00", "2026-11-29", now)).toBe("20:00");
  });
});
