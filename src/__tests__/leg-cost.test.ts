import { describe, expect, it } from "vitest";
import { legCost } from "@/src/utils/format";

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
