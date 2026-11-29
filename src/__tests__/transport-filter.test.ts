import { describe, expect, it } from "vitest";
import type { RouteOption, TransportMode } from "@/src/types";
import { filterByModes, modeCounts, toggleMode } from "@/src/utils/transport-filter";

const opt = (id: string, mode: TransportMode) => ({ id, mode }) as RouteOption;
const options = [opt("a", "plane"), opt("b", "train"), opt("c", "train"), opt("d", "car")];

describe("transport filter", () => {
  it("counts only the modes present, in a stable order", () => {
    expect(modeCounts(options)).toEqual([
      { mode: "train", count: 2 },
      { mode: "plane", count: 1 },
      { mode: "car", count: 1 },
    ]);
    expect(modeCounts([])).toEqual([]);
  });

  it("keeps every option when no mode is picked", () => {
    expect(filterByModes(options, [])).toBe(options);
  });

  it("keeps the options whose main mode is picked", () => {
    expect(filterByModes(options, ["train", "car"]).map((o) => o.id)).toEqual(["b", "c", "d"]);
  });

  it("toggles a mode and falls back to all once every mode is picked", () => {
    const available: TransportMode[] = ["train", "plane", "car"];
    expect(toggleMode([], "train", available)).toEqual(["train"]);
    expect(toggleMode(["train"], "train", available)).toEqual([]);
    expect(toggleMode(["train", "plane"], "car", available)).toEqual([]);
  });
});
