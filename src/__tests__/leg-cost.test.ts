import { describe, expect, it } from "vitest";
import { legCost, spanMinutes } from "@/src/utils/format";

const nb = (s: string) => s.replace(/ /g, " ");

describe("legCost", () => {
  it("shows a car trip under 1 euro as < 1 €", () => {
    expect(legCost(0, "car")).toBe(nb("< 1 €"));
  });

  it("keeps free walking and other amounts as they are", () => {
    expect(legCost(0, "walking")).toBe(nb("0 €"));
    expect(legCost(12, "car")).toBe(nb("12 €"));
    expect(legCost(79, "train")).toBe(nb("79 €"));
  });
});

describe("spanMinutes", () => {
  it("measures a leg from its real times", () => {
    expect(spanMinutes("2026-12-24T08:06:00", "2026-12-24T13:33:00")).toBe(327);
    expect(spanMinutes(undefined, "2026-12-24T13:33:00")).toBeNull();
    expect(spanMinutes("2026-12-24T10:00:00", "2026-12-24T09:00:00")).toBeNull();
  });
});
