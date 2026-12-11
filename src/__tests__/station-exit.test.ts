import { describe, expect, it } from "vitest";
import { formatStationExit, pickNearestExit, type StationExit } from "@/src/utils/station-exit";

describe("station exit formatting and selection", () => {
  it("formats ref + name, name only, and ref only", () => {
    expect(formatStationExit({ ref: "2", name: "Rue de Bercy" })).toBe("Sortie 2 – Rue de Bercy");
    expect(formatStationExit({ ref: "2", name: "Sortie 2 Rue de Bercy" })).toBe("Sortie 2 Rue de Bercy");
    expect(formatStationExit({ name: "Place Louis Armand" })).toBe("Place Louis Armand");
    expect(formatStationExit({ ref: "A" })).toBe("Sortie A");
    expect(formatStationExit({})).toBeNull();
    expect(formatStationExit(undefined)).toBeNull();
  });

  it("picks the exit closest to the target coordinates", () => {
    const exits: StationExit[] = [
      { id: "osm-1", label: "Sortie Nord", coords: { lat: 48.846, lng: 2.374 } },
      { id: "osm-2", label: "Sortie Sud", coords: { lat: 48.843, lng: 2.374 } },
    ];
    expect(pickNearestExit(exits, { lat: 48.84, lng: 2.374 })?.id).toBe("osm-2");
    expect(pickNearestExit(exits, { lat: 48.85, lng: 2.374 })?.id).toBe("osm-1");
    expect(pickNearestExit(exits, null)?.id).toBe("osm-1");
    expect(pickNearestExit([], { lat: 48.84, lng: 2.374 })).toBeNull();
  });
});

