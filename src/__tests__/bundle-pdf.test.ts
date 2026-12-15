import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { createElement } from "react";
import { pdf } from "@react-pdf/renderer";
import type { BundleSnapshot, TrainJourney, TripSummary } from "@/src/types";
import { RECAP_EMAIL_SAMPLE } from "@/src/utils/constants/recap-email-sample";
import { addDaysIso, dateOnly, formatDay, isSameDayTrip } from "@/src/utils/date";
import { buildBundlePdfModel, pdfSafe } from "@/src/utils/bundle-pdf";
import { BundlePdfDocument, registerPdfFonts } from "@/src/components/pdf/BundlePdfDocument";
import { getLegTiming } from "@/src/utils/algorithms/timed-segments";
import { bookingLinkVerb } from "@/src/utils/booking";
import { segmentColor } from "@/src/utils/constants/transport";
import { timeOf } from "@/src/utils/format";
import { stayNights, tripTotal } from "@/src/utils/trip";

const SITE = "https://bundleevent.me";
const UUID = "11111111-2222-4333-8444-555555555555";
const LINK = `${SITE}/${UUID}/reserver`;
const GENERATED_AT = new Date("2026-12-11T09:00:00Z");
const PUBLIC_DIR = join(process.cwd(), "public");

function tripFrom(snap: BundleSnapshot = RECAP_EMAIL_SAMPLE, extra: Partial<TripSummary> = {}): TripSummary {
  const sameDay = isSameDayTrip(snap.roundTrip, snap.checkin, snap.checkout);
  const hotelOptIn = !!snap.hotelOptIn;
  const withHotel = !sameDay || hotelOptIn;
  const stayCheckout = !snap.checkin
    ? ""
    : snap.roundTrip && snap.checkout && !sameDay
      ? dateOnly(snap.checkout)
      : addDaysIso(snap.checkin, 1);
  const returnDate = snap.roundTrip ? (sameDay && hotelOptIn ? stayCheckout : dateOnly(snap.checkout)) : "";
  const nights = stayNights(snap.checkin, stayCheckout);
  const hotel = withHotel ? (snap.selectedHotel ?? null) : null;
  const outbound = snap.outboundOption ?? null;
  const ret = snap.roundTrip ? (snap.returnOption ?? null) : null;
  const dayTrip = sameDay && !hotelOptIn;
  const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  let dateLabel = cap(formatDay(snap.checkin));
  if (snap.roundTrip && snap.checkout) {
    dateLabel = dayTrip ? `${dateLabel}, aller-retour dans la journée` : `${dateLabel} → ${formatDay(sameDay ? stayCheckout : snap.checkout)}`;
  }
  const base: TripSummary = {
    departure: snap.departure,
    venue: snap.venue,
    dateLabel,
    checkin: dateOnly(snap.checkin),
    stayCheckout,
    returnDate,
    roundTrip: snap.roundTrip,
    sameDay,
    withHotel,
    nights,
    outbound,
    ret,
    hotel,
    preference: null,
    total: { outbound: 0, hotel: 0, ret: 0, total: 0, allLive: false },
    outboundTrains: [],
    returnTrains: [],
    outboundFlights: [],
    returnFlights: [],
    optionsLoading: false,
    pricesLoading: false,
    hotelLoading: false,
    hotelError: "",
    arriveBy: snap.arriveBy,
    leaveAfter: snap.leaveAfter,
  };
  const trip: TripSummary = { ...base, ...extra };
  if (!("total" in extra)) {
    trip.total = tripTotal({
      outbound: trip.outbound,
      ret: trip.ret,
      hotel: trip.hotel,
      nights: trip.nights,
      roundTrip: trip.roundTrip,
      withHotel: trip.withHotel,
    });
  }
  return trip;
}

function journey(day: string, number: string): TrainJourney {
  return {
    departureAt: `${day}T09:12:00`,
    arrivalAt: `${day}T12:40:00`,
    transfers: 0,
    trains: [
      {
        name: "TGV INOUI",
        number,
        departureStation: "Paris Gare de Lyon",
        arrivalStation: "Lyon Part-Dieu",
        departureTime: `${day}T09:12:00`,
        arrivalTime: `${day}T11:15:00`,
      },
    ],
  };
}

function modelOf(trip: TripSummary, booked: Parameters<typeof buildBundlePdfModel>[1] = {}) {
  return buildBundlePdfModel(trip, booked, LINK, GENERATED_AT);
}

describe("buildBundlePdfModel", () => {
  const trip = tripFrom(RECAP_EMAIL_SAMPLE, {
    preference: "fast",
    hotel: {
      ...RECAP_EMAIL_SAMPLE.selectedHotel!,
      stars: 3,
      rating: 8.4,
      refundable: true,
      board: "BB",
    },
  });
  const model = modelOf(trip);

  it("names the file from the event and stamps the generation time in Paris", () => {
    expect(model.fileName).toBe("voyage-concert-a-la-ldlc-arena.pdf");
    expect(model.brand).toBe("Bundle Events");
    expect(model.generatedAt).toBe(
      new Intl.DateTimeFormat("fr-FR", {
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/Paris",
      }).format(GENERATED_AT),
    );
    expect(buildBundlePdfModel(tripFrom({ ...RECAP_EMAIL_SAMPLE, venue: { ...RECAP_EMAIL_SAMPLE.venue!, name: "!!!" } }), {}, LINK).fileName).toBe(
      "voyage-bundle.pdf",
    );
  });

  it("carries the event, the preference, the split total and the trip link", () => {
    expect(model.eventName).toBe("Concert à la LDLC Arena");
    expect(model.eventAddress).toContain("Décines-Charpieu");
    expect(model.dateLabel).toMatch(/12 déc\..*→.*13 déc\./);
    expect(model.departureName).toBe("12 rue de la Roquette");
    expect(model.preference).toBe("Ton choix : le plus rapide");
    expect(model.preferenceBadge).toBe("Le plus rapide");
    expect(model.tripLink).toBe(LINK);
    expect(model.totalParts.map((part) => part.replace(/\u00a0/g, " "))).toEqual(["Aller 49 €", "Hôtel 78 €", "Retour 49 €"]);
    expect(model.total).toBe("176 €");
    expect(model.estimated).toBe(false);
  });

  it("prices the hotel and keeps an absolute booking link", () => {
    expect(model.hotel?.name).toBe("Hôtel des Canuts");
    expect(model.hotel?.stars).toBe("3 étoiles");
    expect(model.hotel?.rating).toBe("8.4");
    expect(model.hotel?.distance).toMatch(/de la salle$/);
    expect(model.hotel?.checkIn).toMatch(/dès 14:00$/);
    expect(model.hotel?.checkOut).toMatch(/avant 11:00$/);
    expect(model.hotel?.price).toBe("78 €");
    expect(model.hotel?.conditions).toEqual(["Annulation gratuite", "Petit-déjeuner inclus"]);
    expect(model.hotel?.link.href).toContain("booking.com");
    expect(model.hotel?.link.href).toContain("group_adults=1");
    expect(model.hotel?.link.label).toBe("Réserver sur Booking.com");
  });

  it("books the round trip from the outbound leg and keeps Trainline absolute", () => {
    expect(model.legs.map((leg) => leg.title)).toEqual(["Aller", "Retour"]);
    const [outbound, back] = model.legs;
    expect(outbound.departure).toBe("15:15");
    expect(outbound.departLabel).toMatch(/^Départ le .* à 15:15$/);
    expect(outbound.indicative).toBe(true);
    expect(outbound.modes).toMatch(/Train/);
    expect(outbound.co2).toBe("CO₂ bas");
    expect(outbound.soldBy).toBe("Vendu par Trainline");
    expect(outbound.price).toBe("49 €");
    expect(outbound.priceCaption).toBe("Prix Trainline du jour");
    expect(outbound.links).toHaveLength(1);
    expect(outbound.links[0].label).toBe("Réserver sur Trainline (aller-retour)");
    expect(outbound.links[0].href).toMatch(new RegExp(`^${SITE}/api/booking/train\\?`));
    expect(outbound.links[0].href).toContain("returnDate=");
    expect(outbound.conditions.map((c) => c.label)).toContain("conditions SNCF");
    expect(back.price).toBe("Inclus");
    expect(back.links).toEqual([]);
    expect(back.includedNote).toMatch(/carte Aller/);
    expect(back.soldBy).toBe("");
  });

  it("expands the roadmap with the connection wait and says the times are indicative", () => {
    const option = RECAP_EMAIL_SAMPLE.outboundOption!;
    const segments = option.route.segments.map((seg) => (seg.mode === "train" ? { ...seg, waitTimeMinutes: 15 } : seg));
    const waiting = modelOf(tripFrom(RECAP_EMAIL_SAMPLE, { outbound: { ...option, route: { ...option.route, segments } } }));
    const legs = model.roadmap.filter((block) => block.kind === "leg");
    const steps = waiting.roadmap.flatMap((block) => (block.kind === "leg" ? block.steps : []));
    expect(legs[0]?.departure).toBe(model.legs[0].departure);
    expect(legs[1]?.departure).toBe(model.legs[1].departure);
    expect(legs[0]?.indicative).toBe(true);
    expect(steps.some((step) => step.wait === "15 min d'attente à Lyon Part-Dieu")).toBe(true);
    expect(model.roadmap.some((block) => block.kind === "hotel" && block.label.startsWith("Hôtel des Canuts"))).toBe(true);
    expect(model.scheduleNote).toMatch(/Horaires indicatifs/);
    expect(model.dayTripNote).toBeNull();
  });

  it("marks booked blocks", () => {
    const booked = modelOf(trip, { outbound: true, hotel: true, return: false });
    expect(booked.legs[0].booked).toBe(true);
    expect(booked.legs[0].links[0].label).toBe("Revoir sur Trainline (aller-retour)");
    expect(booked.hotel?.booked).toBe(true);
    expect(booked.hotel?.link.label).toBe("Revoir sur Booking.com");
    expect(booked.legs[1].booked).toBe(false);
  });

  it("keeps a one-way trip to a single leg", () => {
    const oneWay = modelOf(tripFrom({ ...RECAP_EMAIL_SAMPLE, roundTrip: false, checkout: "" }));
    expect(oneWay.legs).toHaveLength(1);
    expect(oneWay.legs[0].title).toBe("Aller");
    expect(oneWay.legs[0].price).toBe("49 €");
    expect(oneWay.legs[0].links[0].label).toBe("Réserver sur Trainline");
    expect(oneWay.legs[0].links[0].href).not.toContain("returnDate=");
    expect(oneWay.hotel?.price).toBe("78 €");
    expect(oneWay.total).toBe("127 €");
    expect(oneWay.dateLabel).not.toMatch(/aller-retour/);
    expect(oneWay.dayTripNote).toBeNull();
  });

  it("drops the hotel on a day trip without opt-in", () => {
    const day = modelOf(tripFrom({ ...RECAP_EMAIL_SAMPLE, checkout: RECAP_EMAIL_SAMPLE.checkin, hotelOptIn: false }));
    expect(day.hotel).toBeNull();
    expect(day.dayTripNote).toBe("Aller-retour dans la journée : pas d'hôtel proposé.");
    expect(day.roadmap.some((block) => block.kind === "hotel")).toBe(false);
    expect(day.legs).toHaveLength(2);
    expect(day.totalParts.some((part) => part.startsWith("Hôtel"))).toBe(false);
  });

  it("uses the loaded train times and drops the indicative note", () => {
    const live = modelOf(
      tripFrom(RECAP_EMAIL_SAMPLE, {
        outboundTrains: [journey("2026-12-12", "6603")],
        returnTrains: [journey("2026-12-13", "6612")],
      }),
    );
    const outboundSteps = live.roadmap.flatMap((block) => (block.kind === "leg" ? block.steps : [])).slice(0, 3);
    expect(outboundSteps.some((step) => step.mode === "TGV INOUI 6603" && step.departure === "09:12")).toBe(true);
    expect(live.legs[0].departure).toBe("08:57");
    expect(live.legs[0].departLabel).toMatch(/à 08:57$/);
    expect(live.legs[0].indicative).toBe(false);
    expect(live.legs[1].indicative).toBe(false);
    expect(live.scheduleNote).toBeNull();
  });

  it("never waits for a timetable on a road leg", () => {
    const car = modelOf(tripFrom(RECAP_EMAIL_SAMPLE, { outbound: { ...RECAP_EMAIL_SAMPLE.outboundOption!, mode: "car" } }));
    expect(car.legs[0].indicative).toBe(false);
    expect(car.legs[1].indicative).toBe(true);
  });

  it("shows the departure platform like the Réserver roadmap", () => {
    const option = RECAP_EMAIL_SAMPLE.outboundOption!;
    const segments = option.route.segments.map((seg) => (seg.mode === "train" ? { ...seg, departurePlatform: "7" } : seg));
    const withPlatform = modelOf(tripFrom(RECAP_EMAIL_SAMPLE, { outbound: { ...option, route: { ...option.route, segments } } }));
    const steps = withPlatform.roadmap.flatMap((block) => (block.kind === "leg" ? block.steps : []));
    expect(steps.some((step) => step.platform === "Voie 7")).toBe(true);
    expect(steps.filter((step) => step.mode === "Accès").every((step) => step.platform === null)).toBe(true);
  });

  it("follows the arrive-by and leave-after times like the Réserver screen", () => {
    const timed = tripFrom(RECAP_EMAIL_SAMPLE, { arriveBy: "18:30", leaveAfter: "11:20" });
    const { legs } = modelOf(timed);
    const out = getLegTiming({ option: timed.outbound!, date: timed.checkin, arriveBy: "18:30", flights: [], isReturn: false });
    const back = getLegTiming({ option: timed.ret!, date: timed.returnDate, leaveAfter: "11:20", flights: [], isReturn: true });
    expect(legs[0].departure).toBe(timeOf(out.departureTime));
    expect(legs[0].arrival).toBe(timeOf(out.arrivalTime));
    expect(legs[0].arrival <= "18:30").toBe(true);
    expect(legs[1].departure).toBe(timeOf(back.departureTime));
    expect(legs[1].departure >= "11:20").toBe(true);
  });

  it("keeps urban transit as its own step with the local colour and note", () => {
    const option = RECAP_EMAIL_SAMPLE.outboundOption!;
    const [first, ...rest] = option.route.segments;
    const metro = { ...first, mode: "train" as const, localMode: "metro" as const, label: "Métro 14", access: true };
    const local = modelOf(tripFrom(RECAP_EMAIL_SAMPLE, { outbound: { ...option, route: { ...option.route, segments: [metro, ...rest] } } }));
    const steps = local.roadmap.flatMap((block) => (block.kind === "leg" ? block.steps : []));
    expect(steps[0].mode).toBe("Métro 14");
    expect(steps[0].color).toBe(segmentColor(metro));
    expect(local.legs[0].localNote).toMatch(/tickets d'accès non inclus/);
    expect(modelOf(tripFrom()).legs[0].localNote).toBeNull();
  });

  it("shows an estimated price as a range, doubled on a round-trip link", () => {
    const quote = { amount: 30, max: 50, source: "estimate" as const };
    const option = { ...RECAP_EMAIL_SAMPLE.outboundOption!, quote, modeQuotes: { train: quote } };
    const { legs } = modelOf(tripFrom(RECAP_EMAIL_SAMPLE, { outbound: option }));
    expect(legs[0].price).toBe("de 30 à 50 €");
    expect(legs[0].links[0].price).toBe("60 à 100 € A/R");
  });

  it("never says a Google Maps itinerary is sold or booked", () => {
    const link = { href: "https://www.google.com/maps/dir/", provider: "Google Maps", external: true, mode: "train" as const };
    expect(bookingLinkVerb(link, false)).toBe("Itinéraire sur");
    expect(bookingLinkVerb({ ...link, provider: "Trainline" }, true)).toBe("Revoir sur");
    expect(bookingLinkVerb({ ...link, mode: "walking", provider: "Booking.com" }, false, true)).toBe("Réserver sur");
  });

  it("keeps the arrow and only tidies the spaces", () => {
    expect(pdfSafe("  12:11 →   18:54 ")).toBe("12:11 → 18:54");
  });

  it("renders a PDF file with the embedded font", async () => {
    registerPdfFonts(PUBLIC_DIR);
    const named = { ...model, eventName: "Кино · Łódź Śląsk", hotel: model.hotel && { ...model.hotel, name: "Гостиница Ωmega" } };
    const blob = await pdf(createElement(BundlePdfDocument, { model: named }) as Parameters<typeof pdf>[0]).toBlob();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const text = new TextDecoder("latin1").decode(bytes);
    expect(text.startsWith("%PDF")).toBe(true);
    expect(text).toMatch(/\/FontName \/[A-Z]{6}\+DejaVuSans\b/);
    expect(text).toMatch(/\/FontName \/[A-Z]{6}\+DejaVuSans-Bold\b/);
    expect(text).not.toContain("/Helvetica");
  });
});
