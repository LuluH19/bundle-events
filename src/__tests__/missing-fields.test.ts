import { describe, expect, it } from "vitest";
import {
  missingFieldMessage,
  missingFields,
  missingFieldsMessage,
  missingNotice,
  missingTargets,
  pendingTargets,
} from "@/src/utils/missing-fields";

const place = { id: "x" };
const ctx = { departureQuery: "", venueQuery: "", venueManual: false, roundTrip: true };

describe("missingFields", () => {
  it("is empty exactly when the trip can be composed", () => {
    for (const departure of [null, place])
      for (const venue of [null, place])
        for (const checkin of ["", "2027-03-01"])
          for (const checkout of ["", "2027-03-03"])
            for (const roundTrip of [true, false]) {
              const canCompose = !!(departure && venue && checkin && (!roundTrip || checkout));
              expect(missingFields({ departure, venue, checkin, checkout, roundTrip }).length === 0).toBe(canCompose);
            }
  });

  it("lists the fields in the order of the search card", () => {
    expect(missingFields({ departure: null, venue: null, checkin: "", checkout: "", roundTrip: true })).toEqual(["departure", "venue", "checkin"]);
  });

  it("asks for the return date only on a round trip", () => {
    const base = { departure: place, venue: place, checkin: "2027-03-01", checkout: "" };
    expect(missingFields({ ...base, roundTrip: true })).toEqual(["checkout"]);
    expect(missingFields({ ...base, roundTrip: false })).toEqual([]);
  });

  it("asks for the outbound date on a one-way trip", () => {
    expect(missingFields({ departure: place, venue: place, checkin: "", checkout: "", roundTrip: false })).toEqual(["checkin"]);
  });

  it("only needs the event when departure and dates are set", () => {
    expect(missingFields({ departure: place, venue: null, checkin: "2027-03-01", checkout: "2027-03-03", roundTrip: true })).toEqual(["venue"]);
  });
});

describe("missingTargets", () => {
  it("maps both dates to the single dates button", () => {
    expect(missingTargets(["departure", "checkin"])).toEqual(["departure", "dates"]);
    expect(missingTargets(["venue", "checkout"])).toEqual(["venue", "dates"]);
  });
});

describe("missingFieldMessage", () => {
  it("asks for the departure", () => {
    expect(missingFieldMessage("departure", ctx)).toBe("Indique ton lieu de départ.");
  });

  it("asks to pick a departure suggestion when an address is only typed", () => {
    expect(missingFieldMessage("departure", { ...ctx, departureQuery: "Lyon" })).toBe("Choisis ton lieu de départ dans les suggestions.");
  });

  it("asks to pick a suggestion when the event is only typed", () => {
    expect(missingFieldMessage("venue", { ...ctx, venueQuery: "Hellf" })).toBe("Choisis un événement dans les suggestions.");
    expect(missingFieldMessage("venue", { ...ctx, venueQuery: "12 rue", venueManual: true })).toBe("Choisis une adresse dans les suggestions.");
  });

  it("asks for the event when nothing is typed", () => {
    expect(missingFieldMessage("venue", { ...ctx, venueQuery: "   " })).toBe("Indique ton événement.");
    // One character lists no suggestion yet (SEARCH_MIN_CHARS).
    expect(missingFieldMessage("venue", { ...ctx, venueQuery: " A " })).toBe("Indique ton événement.");
    expect(missingFieldMessage("venue", { ...ctx, venueManual: true })).toBe("Indique l'adresse de ton événement.");
  });

  it("asks for the dates, or a single date on a one-way trip", () => {
    expect(missingFieldMessage("checkin", ctx)).toBe("Choisis tes dates.");
    expect(missingFieldMessage("checkin", { ...ctx, roundTrip: false })).toBe("Choisis ta date.");
    expect(missingFieldMessage("checkout", ctx)).toBe("Choisis ta date de retour.");
  });
});

describe("missingFieldsMessage", () => {
  it("joins one sentence per missing field", () => {
    expect(missingFieldsMessage(["departure", "checkin"], ctx)).toBe("Indique ton lieu de départ. Choisis tes dates.");
    expect(missingFieldsMessage([], ctx)).toBe("");
  });
});

describe("pendingTargets and missingNotice", () => {
  it("drops a flagged field once it is filled", () => {
    expect(pendingTargets(["departure", "venue"], ["venue"])).toEqual(["venue"]);
    expect(missingNotice(["departure", "venue"], ["venue"], { ...ctx, venueQuery: "Accor" })).toBe("Choisis un événement dans les suggestions.");
  });

  it("is silent once every flagged field is filled", () => {
    expect(pendingTargets(["venue"], [])).toEqual([]);
    expect(missingNotice(["venue"], [], ctx)).toBe("");
  });

  it("never mentions a field that was not flagged", () => {
    expect(pendingTargets([], ["departure"])).toEqual([]);
    expect(missingNotice(["venue"], ["departure", "venue"], ctx)).toBe("Indique ton événement.");
  });

  it("keeps the dates flagged when only the return date is still missing", () => {
    expect(pendingTargets(["dates"], ["checkout"])).toEqual(["dates"]);
    expect(missingNotice(["dates"], ["checkout"], ctx)).toBe("Choisis ta date de retour.");
  });
});
