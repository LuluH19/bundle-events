import { describe, expect, it } from "vitest";
import { formatDay, formatSncfDate, localIsoMs, toLocalIso } from "@/src/utils/date";
import { formatDistance, formatDuration, spanMinutes, timeOf } from "@/src/utils/format";
import { getLegTiming, resolveTimedSegments } from "@/src/utils/algorithms/timed-segments";
import { normalizeFlights } from "@/src/adapters/flights/travelpayouts.adapter";
import type { FlightInfo, RouteOption, TrainJourney } from "@/src/types";

const BAD = ["NaN-NaN-NaNTNaN:NaN:NaN", "Invalid Date", "", "2026-13-01T10:00:00", "2026-02-30T10:00", "2026-12-17T25:00", "abc"];

describe("toLocalIso", () => {
  it("keeps the wall-clock time and drops offset, Z and milliseconds", () => {
    expect(toLocalIso("2026-12-17T07:15:00+01:00")).toBe("2026-12-17T07:15:00");
    expect(toLocalIso("2026-12-17T07:15:00.123Z")).toBe("2026-12-17T07:15:00");
    expect(toLocalIso("2026-12-17T07:15")).toBe("2026-12-17T07:15:00");
    expect(toLocalIso("2026-12-17")).toBe("2026-12-17T00:00:00");
  });

  it("refuses anything that is not a real date-time", () => {
    for (const v of [...BAD, undefined, null, 42]) expect(toLocalIso(v)).toBeNull();
    expect(localIsoMs("NaN-NaN-NaN")).toBeNaN();
  });
});

describe("formatters never print NaN or the raw value", () => {
  it("timeOf, formatDay, spanMinutes, formatSncfDate", () => {
    for (const v of BAD) {
      expect(timeOf(v)).toBe("");
      expect(formatDay(v)).toBe("");
      expect(spanMinutes(v, "2026-12-17T10:00:00")).toBeNull();
    }
    expect(timeOf("2026-12-17T07:15:00+01:00")).toBe("07:15");
    expect(timeOf("09:15:00")).toBe("09:15");
    expect(spanMinutes("2026-12-17T07:15:00+01:00", "2026-12-17T08:30:00")).toBe(75);
    expect(formatSncfDate("2026XXXXT999999")).toBe("");
    expect(formatSncfDate("20261217T071500")).toBe("2026-12-17T07:15:00");
  });

  it("formatDuration and formatDistance", () => {
    expect(formatDuration(Number.NaN)).toBe("");
    expect(formatDistance(Number.NaN)).toBe("");
    expect(formatDuration(75)).toBe("1h15");
  });
});

describe("normalizeFlights", () => {
  it("rewrites Travelpayouts times and drops unreadable flights", () => {
    const out = normalizeFlights([
      { airline: "AF", flightNumber: "1", price: 58, departureAt: "2026-12-17T07:15:00+01:00", transfers: 0, durationMinutes: 75 },
      { airline: "AF", flightNumber: "2", price: 60, departureAt: "garbage", transfers: 0, durationMinutes: 75 },
      { airline: "AF", flightNumber: "3", price: Number.NaN, departureAt: "2026-12-17T09:00:00", transfers: 0, durationMinutes: 75 },
      { airline: "AF", flightNumber: "4", price: 70, departureAt: "2026-12-17T12:00:00", transfers: 0, durationMinutes: Number.NaN },
    ]);
    expect(out.map((f) => f.flightNumber)).toEqual(["1", "4"]);
    expect(out[0].departureAt).toBe("2026-12-17T07:15:00");
    expect(out[1].durationMinutes).toBe(0);
    expect(normalizeFlights(null)).toEqual([]);
  });
});

describe("resolveTimedSegments with bad provider or stored data", () => {
  const c = { lat: 43.6, lng: 1.4 };
  const seg = (mode: "car" | "plane" | "train", durationMinutes: number) => ({
    from: { name: "A", coords: c },
    to: { name: "B", coords: c },
    mode,
    coordinates: [],
    distanceKm: 10,
    durationMinutes,
  });
  const make = (mode: string, segments: ReturnType<typeof seg>[], durationMin = 200) =>
    ({ id: mode, mode, route: { segments, totalDistanceKm: 600, totalDurationMinutes: durationMin }, durationMin, distanceKm: 600, price: 58 }) as unknown as RouteOption;

  const noNaN = (segments: ReturnType<typeof resolveTimedSegments>) => {
    for (const s of segments) {
      for (const v of [s.departureTime, s.arrivalTime]) {
        expect(v === undefined || toLocalIso(v) === v).toBe(true);
      }
      expect(Number.isFinite(s.durationMinutes)).toBe(true);
      if (s.waitTimeMinutes !== undefined) expect(Number.isFinite(s.waitTimeMinutes)).toBe(true);
    }
  };

  it("plane: bad flight time falls back to the general timeline", () => {
    const flights = [{ airline: "AF", flightNumber: "1", price: 58, departureAt: "NaN-NaN-NaNTNaN:NaN:NaN", transfers: 0, durationMinutes: 75 }] as FlightInfo[];
    const t = getLegTiming({ option: make("plane", [seg("car", 20), seg("plane", 75), seg("car", 30)]), flights, date: "2026-12-17", isReturn: true });
    noNaN(t.segments);
    expect(t.departureTime).toBe("2026-12-17T10:00:00");
  });

  it("plane: NaN durations from a stored trip give times, not NaN", () => {
    const flights = [{ airline: "AF", flightNumber: "1", price: 58, departureAt: "2026-12-17T07:15:00+01:00", transfers: 0, durationMinutes: Number.NaN }] as FlightInfo[];
    const t = getLegTiming({ option: make("plane", [seg("car", Number.NaN), seg("plane", 75), seg("car", 30)]), flights, date: "2026-12-17" });
    noNaN(t.segments);
    expect(t.segments[1].departureTime).toBe("2026-12-17T07:15:00");
    expect(t.segments[1].arrivalTime).toBe("2026-12-17T08:30:00");
  });

  it("train: journey with broken times falls back to the general timeline", () => {
    const journey = {
      departureAt: "Invalid Date",
      arrivalAt: "",
      transfers: 0,
      trains: [{ name: "TGV", number: "1", departureStation: "A", arrivalStation: "B", departureTime: "", arrivalTime: "NaN" }],
    } as TrainJourney;
    const t = getLegTiming({ option: make("train", [seg("train", 300)], 300), journey, date: "2026-12-17", arriveBy: "18:00" });
    noNaN(t.segments);
    expect(t.departureTime).toBe("2026-12-17T13:00:00");
  });

  it("general: bad date, leaveAfter and arriveBy use the defaults", () => {
    const option = make("car", [seg("car", 60)], 60);
    noNaN(resolveTimedSegments({ option, date: "NaN-NaN-NaN", isReturn: true, leaveAfter: "NaN:NaN" }));
    const back = getLegTiming({ option, date: "2026-12-17", isReturn: true, leaveAfter: "99:99" });
    expect(back.departureTime).toBe("2026-12-17T10:00:00");
    const out = getLegTiming({ option, date: "2026-12-17", arriveBy: "bad" });
    expect(out.departureTime).toBe("2026-12-17T08:00:00");
  });
});
