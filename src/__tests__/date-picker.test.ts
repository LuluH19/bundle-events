import { describe, it, expect } from "vitest";
import {
  outboundDefaultChip,
  pickerApplyLabel,
  pickerSummary,
  popoverPlacement,
  returnDefaultChip,
  returnDefaultTime,
  type PickerState,
} from "@/src/utils/date-picker";

const TODAY = "2026-11-11";

function state(over: Partial<PickerState> = {}): PickerState {
  return { from: "", to: "", arriveBy: "", leaveAfter: "", roundTrip: false, picksReturn: true, today: TODAY, ...over };
}

describe("default time chips", () => {
  it("prefills the outbound with now today and 08:00 another day", () => {
    expect(outboundDefaultChip(TODAY, TODAY)).toBe("Dès maintenant");
    expect(outboundDefaultChip("2026-11-12", TODAY)).toBe("Dès 08:00");
  });

  it("prefills the return with 10:00, or 18:00 on a same-day trip", () => {
    expect(returnDefaultChip(false, "")).toBe("Dès 10:00");
    expect(returnDefaultChip(true, "")).toBe("Dès 18:00");
  });

  it("never prefills a same-day return before the arrival time", () => {
    expect(returnDefaultTime(true, "19:30")).toBe("19:30");
    expect(returnDefaultTime(true, "12:00")).toBe("18:00");
    expect(returnDefaultTime(false, "19:30")).toBe("10:00");
  });
});

describe("pickerApplyLabel", () => {
  it("asks for a date until one is picked", () => {
    expect(pickerApplyLabel(state(), false)).toBe("Choisis tes dates");
    expect(pickerApplyLabel(state({ picksReturn: false }), false)).toBe("Choisis ta date");
  });

  it("asks for the return day when the trip needs one", () => {
    expect(pickerApplyLabel(state({ from: "2026-11-12", roundTrip: true }), true)).toBe("Choisis le jour du retour");
  });

  it("says Valider once the selection is complete, with or without a return", () => {
    expect(pickerApplyLabel(state({ from: "2026-11-12" }), false)).toBe("Valider");
    expect(pickerApplyLabel(state({ from: "2026-11-12", to: "2026-11-14", roundTrip: true }), false)).toBe("Valider");
  });
});

describe("pickerSummary", () => {
  it("is empty without a date", () => {
    expect(pickerSummary(state())).toBe("");
  });

  it("shows the prefilled time of a trip without return, without saying aller simple", () => {
    const s = pickerSummary(state({ from: "2026-11-12" }));
    expect(s).toMatch(/^Aller .+ · départ dès 08:00 · sans retour$/);
    expect(s).not.toMatch(/aller simple/);
  });

  it("starts from now today", () => {
    expect(pickerSummary(state({ from: TODAY }))).toMatch(/départ dès maintenant/);
  });

  it("shows the arrive-by and leave-after times of a stay", () => {
    const s = pickerSummary(state({ from: "2026-11-12", to: "2026-11-14", roundTrip: true, arriveBy: "18:00", leaveAfter: "15:00" }));
    expect(s).toMatch(/arrivée avant 18:00 · retour .+ · départ dès 15:00$/);
  });

  it("shows the default return time of a same-day trip", () => {
    const s = pickerSummary(state({ from: "2026-11-12", to: "2026-11-12", roundTrip: true, arriveBy: "19:30" }));
    expect(s).toMatch(/retour le même jour · départ dès 19:30$/);
  });

  it("waits for the return day on a round trip that needs one", () => {
    expect(pickerSummary(state({ from: "2026-11-12", roundTrip: true }))).toMatch(/départ dès 08:00$/);
  });
});

describe("popoverPlacement", () => {
  const viewport = { width: 1280, height: 800 };
  const panel = { width: 720, height: 560 };

  it("opens below the trigger when it fits, aligned on its right edge", () => {
    expect(popoverPlacement({ top: 100, bottom: 160, left: 700, right: 1000 }, viewport, panel)).toEqual({ top: 168, left: 280, maxHeight: 624 });
  });

  it("opens above the trigger when there is no room below", () => {
    expect(popoverPlacement({ top: 700, bottom: 760, left: 700, right: 1000 }, viewport, panel)).toEqual({ top: 132, left: 280, maxHeight: 684 });
  });

  it("falls back to the full viewport height when neither side fits", () => {
    expect(popoverPlacement({ top: 400, bottom: 460, left: 700, right: 1000 }, viewport, panel)).toEqual({ top: 8, left: 280, maxHeight: 784 });
  });

  it("stays inside the viewport horizontally", () => {
    expect(popoverPlacement({ top: 100, bottom: 160, left: 10, right: 300 }, viewport, panel).left).toBe(8);
    expect(popoverPlacement({ top: 100, bottom: 160, left: 10, right: 300 }, { width: 900, height: 800 }, panel).left).toBe(8);
  });
});
