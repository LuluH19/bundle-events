import { describe, expect, it } from "vitest";
import type { RouteOption, RouteSegment } from "@/src/types";
import { restoreOptionId } from "@/src/utils/algorithms/recommend";
import { getLegTiming, stationSearchTime } from "@/src/utils/algorithms/timed-segments";
import { bookableSpans, spanDepartureAt } from "@/src/utils/algorithms/price";
import { validateBundleData } from "@/src/utils/bundle-validation";
import { transportConditions } from "@/src/utils/fare-conditions";

const station = { name: "Paris", coords: { lat: 48.88, lng: 2.35 } };
const train: RouteSegment = {
  from: station, to: station, mode: "train", label: "TGV",
  distanceKm: 50, durationMinutes: 45, coordinates: [],
};
const rer: RouteSegment = {
  ...train, label: "RER B", access: true, localMode: "rer", distanceKm: 60, durationMinutes: 35.4, waitTimeMinutes: 2.2,
};
const bus: RouteSegment = {
  ...train, mode: "bus", label: "Bus 91", access: true, localMode: "bus", durationMinutes: 9.4,
};
const option: RouteOption = {
  id: "train-transit", mode: "train", accessMode: "transit", durationMin: 92, distanceKm: 160, price: 25,
  route: { segments: [rer, bus, train], totalDurationMinutes: 92, totalDistanceKm: 160, isMultimodal: true },
};

describe("accès à la gare", () => {
  it("cale le départ avant minuit, attentes comprises, sans remplacer le TGV par le RER", () => {
    const departureAt = "2026-12-16T00:15:00";
    const arrivalAt = "2026-12-16T01:00:00";
    const timing = getLegTiming({ option, journey: {
      departureAt, arrivalAt, transfers: 0, trains: [{
        name: "TGV", number: "1", departureStation: "Paris", arrivalStation: "Lille",
        departureTime: departureAt, arrivalTime: arrivalAt,
      }],
    } });
    expect(timing.departureTime).toBe("2026-12-15T23:28:00");
    expect(timing.segments.map(s => s.label)).toEqual(["RER B", "Bus 91", "TGV 1"]);
    expect(timing.segments[1].arrivalTime).toBe(departureAt);
    expect(stationSearchTime(option, "2026-12-15T23:28", "departure")).toBe(departureAt);
    const reverse = { ...option, route: { ...option.route, segments: [train, rer, bus] } };
    expect(stationSearchTime(reverse, departureAt, "arrival")).toBe("2026-12-15T23:28:00");
    const spans = bookableSpans(option);
    expect(spans.map(s => s.start)).toEqual([2]);
    expect(spanDepartureAt(option, spans[0], { iso: arrivalAt, represents: "arrival" })).toBe("2026-12-16T00:15");
    expect(transportConditions(option).map(c => c.carrier)).toEqual(["SNCF"]);
  });

  it("relit un ancien accès estimé et conserve le mode principal au recalcul", () => {
    const legacy: RouteOption = {
      ...option, id: "train-bus", accessMode: "bus",
      route: { ...option.route, segments: [{ ...train, mode: "bus", access: true, label: "Accès à la gare" }, train] },
    };
    expect(validateBundleData({ returnOption: legacy }).ok).toBe(true);
    const car = { ...option, mode: "car" as const, id: "car-direct", durationMin: 10 };
    expect(restoreOptionId([car, option], legacy.id, "fast")).toBe(option.id);
    expect(restoreOptionId([car, { ...legacy, id: "train-walking" }], option.id, "fast")).toBe("train-walking");
  });
});
