import { describe, it, expect } from "vitest";
import type { HotelMapItem, RouteOption, TransportMode } from "@/src/types";
import { pickOption, pickHotel, optionBadges, optionCo2Kg, followPreference } from "@/src/utils/algorithms/recommend";

function option(id: string, mode: TransportMode, durationMin: number, price: number, km = 500): RouteOption {
  return {
    id,
    mode,
    durationMin,
    price,
    distanceKm: km,
    route: {
      segments: [
        {
          from: { name: "A", coords: { lat: 48, lng: 2 } },
          to: { name: "B", coords: { lat: 45, lng: 4 } },
          mode,
          coordinates: [],
          distanceKm: km,
          durationMinutes: durationMin,
        },
      ],
      totalDistanceKm: km,
      totalDurationMinutes: durationMin,
      isMultimodal: false,
    },
  };
}

const VENUE = { lat: 44.86, lng: -0.52 };

function hotel(id: string, kmNorth: number, price: number | undefined, rating?: number): HotelMapItem {
  return {
    id,
    name: id,
    locationName: "Bordeaux",
    coords: { lat: VENUE.lat + kmNorth / 111, lng: VENUE.lng },
    pricePerNight: price,
    rating,
  };
}

describe("pickOption", () => {
  const options = [
    option("train", "train", 270, 79),
    option("bus", "bus", 520, 29),
    option("plane", "plane", 200, 140),
  ];

  it("returns the fastest option by default", () => {
    expect(pickOption(options, "fast")?.id).toBe("plane");
  });

  it("returns the cheapest option", () => {
    expect(pickOption(options, "cheap")?.id).toBe("bus");
  });

  it("returns the lowest CO2 option", () => {
    expect(pickOption(options, "green")?.id).toBe("train");
  });

  it("returns null without options", () => {
    expect(pickOption([], "fast")).toBeNull();
  });

  it("labels each winner once per preference", () => {
    expect(optionBadges(options)).toEqual({ plane: ["fast"], bus: ["cheap"], train: ["green"] });
  });

  it("computes CO2 from segment distances", () => {
    expect(optionCo2Kg(option("t", "train", 60, 10, 100))).toBeCloseTo(0.3);
  });
});

describe("pickHotel", () => {
  const hotels = [
    hotel("far-cheap", 8, 40, 7),
    hotel("walk-good", 1, 95, 9),
    hotel("walk-cheap", 1.2, 70, 7.5),
    hotel("walk-closest", 0.3, 120, 6),
  ];

  it("picks the cheapest hotel for the cheap preference", () => {
    expect(pickHotel(hotels, VENUE, "cheap")?.id).toBe("far-cheap");
  });

  it("picks the closest hotel for the green preference", () => {
    expect(pickHotel(hotels, VENUE, "green")?.id).toBe("walk-closest");
  });

  it("picks the closest hotel for the fast preference", () => {
    expect(pickHotel(hotels, VENUE, "fast")?.id).toBe("walk-closest");
  });

  it("stays within the radius when hotels are inside it", () => {
    expect(pickHotel(hotels, VENUE, "cheap", 5)?.id).toBe("walk-cheap");
    expect(pickHotel([hotel("a", 12, 60), hotel("b", 20, 50)], VENUE, "cheap", 5)?.id).toBe("b");
  });

  it("breaks a distance tie with the rating", () => {
    expect(pickHotel([hotel("low", 1, 80, 6), hotel("high", 1, 90, 9)], VENUE, "fast")?.id).toBe("high");
  });

  it("ignores hotels without a price when priced ones exist", () => {
    expect(pickHotel([hotel("no-price", 0.2, undefined, 10), hotel("priced", 0.5, 80, 7)], VENUE, "green")?.id).toBe("priced");
    expect(pickHotel([hotel("no-price", 0.2, undefined, 10), hotel("priced", 0.5, 80, 7)], VENUE, "cheap")?.id).toBe("priced");
  });

  it("returns null without hotels", () => {
    expect(pickHotel([], VENUE, "fast")).toBeNull();
  });
});

describe("followPreference", () => {
  const estimated = [option("train", "train", 120, 95), option("bus", "bus", 300, 35), option("car", "car", 280, 70)];
  const quoted = [option("train", "train", 120, 25), option("bus", "bus", 300, 40), option("car", "car", 280, 70)];

  it("re-picks the cheapest outbound once the live fares replace the estimates", () => {
    const beforeQuotes = followPreference(estimated, null, "cheap");
    expect(beforeQuotes).toBe("bus");
    expect(followPreference(quoted, beforeQuotes, "cheap")).toBe("train");
  });

  it("keeps a manual choice when no preference is active", () => {
    expect(followPreference(quoted, "car", null)).toBe("car");
  });

  it("falls back to the fastest option when the manual choice is gone", () => {
    expect(followPreference(quoted, "plane", null)).toBe("train");
  });

  it("returns null without options", () => {
    expect(followPreference([], "train", "cheap")).toBeNull();
  });
});
