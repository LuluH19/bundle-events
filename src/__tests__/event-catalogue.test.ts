import { describe, expect, it } from "vitest";
import type { Venue } from "@/src/types";
import { eventProminence, featureMajorEvents, isMajorEvent } from "@/src/utils/algorithms/event-prominence";
import { isDatedEvent } from "@/src/utils/event-dates";

const venue = (id: string, extra: Partial<Venue> = {}): Venue => ({
  id,
  name: id,
  address: "",
  coords: { lat: 48.85, lng: 2.35 },
  city: "Paris",
  startDate: "2026-12-20",
  ...extra,
});

const headline = (id: string, extra: Partial<Venue> = {}) =>
  venue(id, { details: { performers: ["Artiste"], price: { min: 40, currency: "EUR" }, image: "https://img/x.jpg" }, ...extra });

describe("eventProminence", () => {
  it("met en avant un événement avec artistes, prix et image", () => {
    expect(eventProminence(headline("a"))).toBe(4);
    expect(isMajorEvent(headline("a"))).toBe(true);
  });

  it("compte une grande jauge", () => {
    expect(isMajorEvent(venue("b", { capacity: 20000, details: { image: "https://img/y.jpg" } }))).toBe(true);
  });

  it("ne met pas en avant un événement sans signal", () => {
    expect(isMajorEvent(venue("c", { details: { image: "https://img/z.jpg" } }))).toBe(false);
  });

  it("ignore un lieu sans date et un événement annulé", () => {
    expect(eventProminence(headline("d", { startDate: undefined }))).toBe(0);
    expect(isMajorEvent(headline("e", { details: { performers: ["X"], price: { min: 1, currency: "EUR" }, status: "cancelled" } }))).toBe(false);
  });
});

describe("featureMajorEvents", () => {
  it("garde au plus trois événements à la une et l'ordre des dates pour le reste", () => {
    const list = [venue("1"), headline("2"), headline("3"), venue("4"), headline("5"), headline("6", { capacity: 30000 })];
    const { featured, rest } = featureMajorEvents(list);
    expect(featured.map((v) => v.id)).toEqual(["6", "2", "3"]);
    expect(rest.map((v) => v.id)).toEqual(["1", "4", "5"]);
  });

  it("ne met rien à la une quand aucun événement n'est majeur", () => {
    const list = [venue("1"), venue("2")];
    expect(featureMajorEvents(list)).toEqual({ featured: [], rest: list });
  });
});

describe("isDatedEvent", () => {
  it("écarte les lieux permanents sans date", () => {
    expect(isDatedEvent({}, 31)).toBe(false);
    expect(isDatedEvent({ startDate: "pas une date" }, 31)).toBe(false);
  });

  it("écarte les activités étalées sur des mois", () => {
    expect(isDatedEvent({ startDate: "2026-01-01", endDate: "2027-12-31" }, 31)).toBe(false);
  });

  it("garde un événement daté court", () => {
    expect(isDatedEvent({ startDate: "2026-12-20" }, 31)).toBe(true);
    expect(isDatedEvent({ startDate: "2026-12-20T20:00:00", endDate: "2026-12-22" }, 31)).toBe(true);
  });
});
