import { describe, expect, it } from "vitest";
import { eventTripDates, isTownType, matchTopCities, nearestCity, normalizeText } from "@/src/utils/places";
import { addressVenue, cityVenue } from "@/src/utils/venue-suggestions";
import { TOP_CITIES } from "@/src/utils/constants/top-cities";
import { EVENT_CITIES } from "@/src/utils/constants/cities";

describe("matchTopCities", () => {
  it("suggests big cities from the first letter, accents ignored", () => {
    expect(matchTopCities("p").map((c) => c.name)).toEqual(["Paris", "Perpignan", "Poitiers", "Pau", "Aix-en-Provence"]);
    expect(matchTopCities("sai")[0].name).toBe("Saint-Étienne");
    expect(matchTopCities("ETIENNE")[0].name).toBe("Saint-Étienne");
    expect(matchTopCities("69")[0].name).toBe("Lyon");
    expect(matchTopCities("  ")).toEqual([]);
  });

  it("caps the list", () => {
    expect(matchTopCities("a").length).toBeLessThanOrEqual(5);
  });

  it("covers every event city", () => {
    for (const city of EVENT_CITIES) expect(TOP_CITIES.some((c) => c.name === city)).toBe(true);
  });
});

describe("normalizeText", () => {
  it("strips accents and punctuation", () => {
    expect(normalizeText(" Nîmes-Centre ")).toBe("nimes centre");
  });
});

describe("city precision", () => {
  it("flags towns, not addresses or venues", () => {
    expect(isTownType("municipality")).toBe(true);
    expect(isTownType("place")).toBe(true);
    expect(isTownType("housenumber")).toBe(false);
    expect(isTownType("street")).toBe(false);
    expect(isTownType(undefined)).toBe(false);
  });

  it("marks city venues and town addresses", () => {
    expect(cityVenue(TOP_CITIES[0]).precision).toBe("city");
    const coords = { lat: 45.76, lng: 4.83 };
    expect(addressVenue({ displayName: "Lyon, 69000", address: "Rhône", coords, type: "municipality" }).precision).toBe("city");
    expect(addressVenue({ displayName: "12 Rue X, 69001 Lyon", address: "69001 Lyon", coords, type: "housenumber" }).precision).toBeUndefined();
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
