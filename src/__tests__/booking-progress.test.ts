import { describe, it, expect } from "vitest";
import { bookingHeadline, bookingHint, bookingItemStatus, bookingProgress, nextBookingLabel } from "@/src/utils/booking-progress";

describe("bookingProgress", () => {
  it("orders the items aller, hôtel, retour whatever the input order", () => {
    const p = bookingProgress(["outbound", "return", "hotel"], {});
    expect(p.items.map((i) => i.key)).toEqual(["outbound", "hotel", "return"]);
    expect(p.next).toBe("outbound");
    expect(p.all).toBe(false);
  });

  it("points at the first item left to book", () => {
    const p = bookingProgress(["outbound", "return", "hotel"], { outbound: true });
    expect(p.done).toBe(1);
    expect(p.next).toBe("hotel");
    expect(nextBookingLabel(p)).toBe("Réserver l'hôtel");
  });

  it("ignores a booked flag for an item the trip no longer has", () => {
    const p = bookingProgress(["outbound", "return"], { hotel: true });
    expect(p.done).toBe(0);
    expect(p.count).toBe(2);
    expect(nextBookingLabel(p)).toBe("Réserver l'aller");
  });

  it("confirms once everything is booked and offers to share", () => {
    const p = bookingProgress(["outbound"], { outbound: true });
    expect(p.all).toBe(true);
    expect(p.next).toBeNull();
    expect(bookingHeadline(p)).toBe("Tout est réservé, bon concert !");
    expect(nextBookingLabel(p)).toBe("Partager mon voyage");
  });

  it("is never complete without any item", () => {
    expect(bookingProgress([], {}).all).toBe(false);
  });
});

describe("booking messages", () => {
  it("says how many bookings are left", () => {
    expect(bookingHeadline(bookingProgress(["outbound", "return", "hotel"], {}))).toBe("Rien de réservé pour l'instant · 3 réservations à faire");
    expect(bookingHeadline(bookingProgress(["outbound", "return", "hotel"], { outbound: true, hotel: true }))).toBe("2 sur 3 réservés");
  });

  it("no longer talks about a feuille de route", () => {
    const all = bookingProgress(["outbound"], { outbound: true });
    expect(bookingHint(all)).not.toMatch(/feuille de route/i);
    expect(bookingHint(all)).toMatch(/Ton programme jour par jour/);
  });

  it("gives the state of each booking", () => {
    const [outbound, ret] = bookingProgress(["outbound", "return"], { outbound: true }).items;
    expect(bookingItemStatus(outbound)).toBe("Aller : réservé");
    expect(bookingItemStatus(ret)).toBe("Retour : à réserver");
  });
});
