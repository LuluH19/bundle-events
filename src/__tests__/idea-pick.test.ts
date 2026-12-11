import { describe, expect, it } from "vitest";
import { ideaPickedMessage } from "@/src/utils/idea-pick";

describe("ideaPickedMessage", () => {
  it("confirms the pick and asks for the departure first", () => {
    expect(ideaPickedMessage("Hellfest", false, false)).toBe("« Hellfest » est dans ta recherche. Dis-nous d'où tu pars.");
    expect(ideaPickedMessage("Hellfest", false, true)).toBe("« Hellfest » est dans ta recherche. Dis-nous d'où tu pars.");
  });

  it("asks for the dates once the departure is known", () => {
    expect(ideaPickedMessage("Hellfest", true, false)).toBe("« Hellfest » est dans ta recherche. Choisis tes dates.");
  });

  it("points to the search button when everything is filled", () => {
    expect(ideaPickedMessage("Hellfest", true, true)).toBe("« Hellfest » est dans ta recherche. Clique sur « Voir mon voyage ».");
  });
});
