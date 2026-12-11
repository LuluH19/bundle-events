import { PREFERENCE_LABEL } from "@/src/components/trip/OptionList";
import type { BookedState, FlightInfo, HotelMapItem, Location, RouteOption, RouteSegment, TrainJourney, TransportMode, TripSummary } from "@/src/types";
import { getBookingLinks, getHotelBookingLink, type BookingLink } from "@/src/utils/booking";
import { MODE_COLOR, MODE_META, MODE_SHORT } from "@/src/utils/constants/transport";
import { formatDay } from "@/src/utils/date";
import { hotelConditions, transportConditions } from "@/src/utils/fare-conditions";
import { formatDistance, formatDuration, legCost, spanMinutes, timeOf } from "@/src/utils/format";
import { getHotelDistance } from "@/src/utils/hotel";
import { priceAmountLabel, priceCaption } from "@/src/utils/price-label";
import { resolveTimedSegments } from "@/src/utils/algorithms/timed-segments";
import { modeSummary, transferLabel } from "@/src/utils/trip";

const TICKETED = new Set(["plane", "train", "bus"]);
const SCHEDULE_NOTE = "Horaires indicatifs : les trains et les vols du jour ne sont pas encore chargés.";
const INCLUDED_NOTE =
  "Réserve l'aller-retour depuis la carte Aller (Kayak / Trainline). Le total additionne les allers simples ; le forfait A/R chez le vendeur peut être moins cher.";
const DAY_TRIP_NOTE = "Aller-retour dans la journée : pas d'hôtel proposé.";

export interface PdfLink {
  label: string;
  href: string;
  price: string | null;
}

export interface PdfConditionLink {
  label: string;
  href: string;
}

export interface PdfLegendItem {
  label: string;
  color: string;
}

export interface PdfLeg {
  title: string;
  day: string;
  booked: boolean;
  summary: string;
  modes: string;
  transfers: string;
  co2: string;
  departLabel: string;
  departure: string;
  arrival: string;
  duration: string;
  indicative: boolean;
  price: string;
  priceCaption: string;
  soldBy: string;
  modeColor: string;
  trainBanner: boolean;
  legend: PdfLegendItem[];
  includedNote: string | null;
  links: PdfLink[];
  conditions: PdfConditionLink[];
  planeNote: string | null;
}

export interface PdfHotel {
  name: string;
  place: string;
  stars: string | null;
  rating: string | null;
  distance: string | null;
  checkIn: string;
  checkOut: string;
  price: string;
  priceDetail: string | null;
  soldBy: string;
  conditions: string[];
  conditionsNote: string;
  link: PdfLink;
  booked: boolean;
}

export interface PdfRoadmapStep {
  mode: string;
  color: string;
  from: string;
  to: string;
  departure: string;
  arrival: string;
  duration: string;
  wait: string | null;
}

export type PdfRoadmapBlock =
  | { kind: "day"; label: string }
  | {
      kind: "leg";
      title: string;
      from: string;
      to: string;
      departure: string;
      arrival: string;
      duration: string;
      indicative: boolean;
      steps: PdfRoadmapStep[];
    }
  | { kind: "hotel"; label: string };

export interface BundlePdfModel {
  fileName: string;
  brand: string;
  eventName: string;
  eventAddress: string;
  dateLabel: string;
  departureName: string;
  preference: string;
  preferenceBadge: string;
  tripLink: string;
  generatedAt: string;
  totalParts: string[];
  total: string;
  estimated: boolean;
  progress: string;
  progressRatio: number;
  progressHint: string;
  scheduleNote: string | null;
  legs: PdfLeg[];
  hotel: PdfHotel | null;
  dayTripNote: string | null;
  roadmap: PdfRoadmapBlock[];
}

/** Helvetica ne dessine pas la flèche, le « environ » ni l'indice de CO₂. */
export function pdfSafe(value: string): string {
  return value
    .replace(/→/g, " - ")
    .replace(/≈/g, "env. ")
    .replace(/—/g, "-")
    .replace(/CO₂/g, "CO2")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function bundlePdfFileName(eventName: string): string {
  const slug = eventName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return `voyage-${slug || "bundle"}.pdf`;
}

function originOf(tripLink: string): string {
  try {
    return new URL(tripLink).origin;
  } catch {
    return "";
  }
}

function absolute(origin: string, href: string): string {
  if (!href.startsWith("/")) return href;
  return origin ? `${origin}${href}` : href;
}

function formatGeneratedAt(date: Date): string {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Paris",
  }).format(date);
}

function legLinks(trip: TripSummary): { outbound: BookingLink[]; ret: BookingLink[]; roundTripModes: Set<string> } {
  const { outbound, ret, departure, venue, checkin, returnDate, roundTrip } = trip;
  if (!outbound) return { outbound: [], ret: [], roundTripModes: new Set() };
  const retLinks = roundTrip && ret ? getBookingLinks(ret, venue, departure, returnDate) : [];
  const retModes = new Set(retLinks.map((l) => l.mode));
  const combined =
    roundTrip && ret
      ? getBookingLinks(outbound, departure, venue, checkin, { returnDateISO: returnDate }).filter((l) => l.roundTrip && retModes.has(l.mode))
      : [];
  const roundTripModes = new Set<string>(combined.map((l) => l.mode));
  const single = getBookingLinks(outbound, departure, venue, checkin).filter((l) => !roundTripModes.has(l.mode));
  return {
    outbound: [...combined, ...single],
    ret: retLinks.filter((l) => !roundTripModes.has(l.mode)),
    roundTripModes,
  };
}

function linkPrice(option: RouteOption, link: BookingLink): string | null {
  if (!TICKETED.has(link.mode)) return null;
  const part = option.modeQuotes?.[link.mode as "plane" | "train" | "bus"];
  if (!part) return null;
  const approx = part.source !== "live" ? "≈ " : "";
  if (link.roundTrip) return `${approx}${part.amount * 2} € A/R`;
  return `${approx}${part.amount} €`;
}

function linkLabel(link: BookingLink, booked: boolean): string {
  const ticketed = TICKETED.has(link.mode);
  const verb = ticketed ? (booked ? "Revoir sur" : "Réserver sur") : "Itinéraire sur";
  return `${verb} ${link.provider}${link.roundTrip ? " (aller-retour)" : ""}`;
}

/** Only trains and flights get a timetable of the day; road legs have no schedule to wait for. */
function awaitsSchedule(option: RouteOption, trains: TrainJourney[], flights: FlightInfo[]): boolean {
  if (option.mode === "train") return !trains[0]?.trains?.length;
  if (option.mode === "plane") return !flights[0]?.departureAt;
  return false;
}

function timedSegments(option: RouteOption, trains: TrainJourney[], flights: FlightInfo[], date: string, isReturn: boolean): RouteSegment[] {
  const segments = resolveTimedSegments({
    option,
    journey: trains[0],
    flights,
    date,
    isReturn,
  });
  return segments.length > 0 ? segments : option.route.segments;
}

function stepOf(seg: RouteSegment, minutes: number, toName: string): PdfRoadmapStep {
  return {
    mode: seg.label || MODE_SHORT[seg.mode],
    color: MODE_COLOR[seg.mode],
    from: seg.from.name,
    to: toName,
    departure: timeOf(seg.departureTime ?? ""),
    arrival: timeOf(seg.arrivalTime ?? ""),
    duration: formatDuration(minutes),
    wait: seg.waitTimeMinutes != null && seg.waitTimeMinutes > 0 ? `Correspondance · ${formatDuration(seg.waitTimeMinutes)} d'attente` : null,
  };
}

function isAccess(seg: RouteSegment, main: TransportMode): boolean {
  if (seg.mode === "walking") return true;
  if (seg.mode === "car" && main !== "car") return true;
  return !!seg.access && seg.mode !== main;
}

/** Groups the walk and the drive to the station into one "Accès" line. */
function roadmapSteps(segments: RouteSegment[], main: TransportMode): PdfRoadmapStep[] {
  const steps: PdfRoadmapStep[] = [];
  let index = 0;
  while (index < segments.length) {
    if (!isAccess(segments[index], main)) {
      const seg = segments[index];
      steps.push(stepOf(seg, seg.durationMinutes, seg.to.name));
      index += 1;
      continue;
    }
    let end = index;
    let minutes = 0;
    let wait: string | null = null;
    while (end < segments.length && isAccess(segments[end], main)) {
      const seg = segments[end];
      minutes += seg.durationMinutes;
      if (seg.waitTimeMinutes != null && seg.waitTimeMinutes > 0) {
        wait = `Correspondance · ${formatDuration(seg.waitTimeMinutes)} d'attente`;
      }
      end += 1;
    }
    const last = segments[end - 1];
    const step = stepOf(segments[index], minutes, last.to.name);
    step.mode = "Accès";
    step.color = MODE_COLOR.walking;
    step.arrival = timeOf(last.arrivalTime ?? "");
    step.wait = wait;
    steps.push(step);
    index = end;
  }
  return steps;
}

function buildLeg(
  title: string,
  option: RouteOption,
  date: string,
  isReturn: boolean,
  trains: TrainJourney[],
  flights: FlightInfo[],
  links: BookingLink[],
  included: boolean,
  booked: boolean,
  pricesLoading: boolean,
  origin: string,
  fromName: string,
  toName: string,
): { leg: PdfLeg; block: Extract<PdfRoadmapBlock, { kind: "leg" }> } {
  const segments = timedSegments(option, trains, flights, date, isReturn);
  const indicative = awaitsSchedule(option, trains, flights);
  const journey = option.mode === "train" ? trains[0] : undefined;
  const cardDeparture = journey?.departureAt;
  const cardArrival = journey?.arrivalAt;
  const hasClock = !!(cardDeparture && cardArrival);
  const departure = hasClock ? timeOf(cardDeparture) : "";
  const arrival = hasClock ? timeOf(cardArrival) : "";
  const waitMinutes =
    journey?.trains?.reduce((sum, train) => sum + (train.waitTimeAfterMinutes || 0), 0) ||
    (option.route.segments || []).reduce((sum, seg) => sum + (seg.waitTimeMinutes || 0), 0);
  const modes = modeSummary(option);
  const transfers = `${transferLabel(option)}${waitMinutes > 0 ? ` (${formatDuration(waitMinutes)} d'attente)` : ""}`;
  const quote = option.quote ?? { amount: option.price, source: "estimate" as const };
  const pending = pricesLoading && !option.quote;
  const conditions = transportConditions(option).map((c) => ({ label: `conditions ${c.carrier}`, href: c.url }));
  const plane = links.find((l) => l.mode === "plane");
  const doorDeparture = timeOf(segments[0]?.departureTime ?? "");
  const doorArrival = timeOf(segments[segments.length - 1]?.arrivalTime ?? "");

  const leg: PdfLeg = {
    title,
    day: formatDay(date),
    booked,
    summary: `${modes} · ${transfers}`,
    modes,
    transfers,
    co2: `CO2 ${MODE_META[option.mode].co2.toLowerCase()}`,
    departLabel: hasClock ? `Départ le ${formatDay(date)} à ${departure}` : "",
    departure,
    arrival,
    duration: formatDuration(hasClock ? (spanMinutes(cardDeparture, cardArrival) ?? option.durationMin) : option.durationMin),
    indicative,
    price: included ? "Inclus" : pending ? "—" : priceAmountLabel(quote, option.mode),
    priceCaption: included
      ? `Dans l'aller-retour · équiv. ${option.price} € en aller simple`
      : pending
        ? "Prix en cours de calcul"
        : priceCaption(quote),
    soldBy: included ? "" : `Vendu par ${links[0]?.provider ?? "le transporteur"}`,
    modeColor: MODE_COLOR[option.mode],
    trainBanner: option.mode === "train",
    legend: [],
    includedNote: included ? INCLUDED_NOTE : null,
    links: included
      ? []
      : links.map((l) => ({
          label: linkLabel(l, booked),
          href: absolute(origin, l.href),
          price: linkPrice(option, l),
        })),
    conditions,
    planeNote: plane ? `selon la compagnie aérienne, affichées sur ${plane.provider}` : null,
  };

  const steps = roadmapSteps(segments, option.mode);
  leg.legend = steps.map((step) => ({ label: step.mode, color: step.color }));

  const block: Extract<PdfRoadmapBlock, { kind: "leg" }> = {
    kind: "leg",
    title,
    from: fromName,
    to: toName,
    departure: doorDeparture,
    arrival: doorArrival,
    duration: formatDuration(spanMinutes(segments[0]?.departureTime, segments[segments.length - 1]?.arrivalTime) ?? option.durationMin),
    indicative,
    steps,
  };

  return { leg, block };
}

function hotelDistanceLabel(hotel: HotelMapItem, venue: Location | null): string | null {
  const km = getHotelDistance(hotel, venue);
  if (km == null) return null;
  const near = km <= 2.5 ? `${Math.max(1, Math.round((km / 4.8) * 60))} min à pied` : formatDistance(km);
  return `${near} de la salle`;
}

function buildHotel(trip: TripSummary, booked: boolean, origin: string): PdfHotel | null {
  const hotel = trip.withHotel ? trip.hotel : null;
  if (!hotel) return null;
  const booking = getHotelBookingLink(hotel, trip.checkin, trip.stayCheckout, { adults: 1 });
  const { cancellation, board } = hotelConditions(hotel);
  const conditions = [cancellation?.label, board].filter((line): line is string => !!line);
  const nights = trip.nights > 1 ? `pour ${trip.nights} nuits` : null;
  return {
    name: hotel.name,
    place: hotel.locationName,
    stars: hotel.stars ? `${hotel.stars} étoile${hotel.stars > 1 ? "s" : ""}` : null,
    rating: hotel.rating != null ? String(hotel.rating) : null,
    distance: hotelDistanceLabel(hotel, trip.venue),
    checkIn: `${formatDay(trip.checkin)} dès 14:00`,
    checkOut: `${formatDay(trip.stayCheckout)} avant 11:00`,
    price: hotel.pricePerNight ? `${trip.total.hotel} €` : "—",
    priceDetail: hotel.pricePerNight ? nights : null,
    soldBy: `Vendu par ${booking.provider}`,
    conditions,
    conditionsNote:
      hotel.refundable === undefined
        ? `Conditions d'annulation à vérifier sur ${booking.provider}.`
        : `Conditions du tarif trouvé, à confirmer sur ${booking.provider} avant de payer.`,
    link: {
      label: `${booked ? "Revoir sur" : "Réserver sur"} ${booking.provider}`,
      href: absolute(origin, booking.href),
      price: null,
    },
    booked,
  };
}

export function buildBundlePdfModel(trip: TripSummary, booked: BookedState, tripLink: string, generatedAt: Date = new Date()): BundlePdfModel {
  const origin = originOf(tripLink);
  const links = legLinks(trip);
  const home = trip.departure?.name ?? "Départ";
  const venueName = trip.venue?.name ?? "Événement";
  const legs: PdfLeg[] = [];
  const roadmap: PdfRoadmapBlock[] = [];

  if (trip.outbound) {
    const built = buildLeg(
      "Aller",
      trip.outbound,
      trip.checkin,
      false,
      trip.outboundTrains,
      trip.outboundFlights,
      links.outbound,
      false,
      !!booked.outbound,
      trip.pricesLoading,
      origin,
      home,
      venueName,
    );
    legs.push(built.leg);
    roadmap.push({ kind: "day", label: formatDay(trip.checkin) });
    roadmap.push(built.block);
  }

  const hotel = buildHotel(trip, !!booked.hotel, origin);
  if (hotel) roadmap.push({ kind: "hotel", label: `${hotel.name}, à partir de 14:00` });

  if (trip.roundTrip && trip.ret) {
    const included = links.ret.length === 0 && links.roundTripModes.size > 0;
    const built = buildLeg(
      "Retour",
      trip.ret,
      trip.returnDate,
      true,
      trip.returnTrains,
      trip.returnFlights,
      links.ret,
      included,
      !!booked.return,
      trip.pricesLoading,
      origin,
      venueName,
      home,
    );
    legs.push(built.leg);
    roadmap.push({ kind: "day", label: formatDay(trip.returnDate) });
    roadmap.push(built.block);
  }

  const done = legs.filter((leg) => leg.booked).length + (hotel?.booked ? 1 : 0);
  const count = legs.length + (hotel ? 1 : 0);
  const allBooked = count > 0 && done === count;
  const totalParts = [`Aller ${legCost(trip.total.outbound, trip.outbound?.mode)}`];
  if (trip.withHotel && trip.hotel) totalParts.push(`Hôtel ${trip.total.hotel} €`);
  if (trip.roundTrip) totalParts.push(`Retour ${legCost(trip.total.ret, trip.ret?.mode)}`);
  const eventName = trip.venue?.name ?? "Ton événement";

  return {
    fileName: bundlePdfFileName(eventName),
    brand: "Bundle Events",
    eventName,
    eventAddress: trip.venue?.address ?? "",
    dateLabel: trip.dateLabel,
    departureName: trip.departure?.name ?? "ton départ",
    preference: trip.preference ? `Ton choix : ${PREFERENCE_LABEL[trip.preference].toLowerCase()}` : "Choix personnalisé",
    preferenceBadge: trip.preference ? PREFERENCE_LABEL[trip.preference] : "Ton choix",
    tripLink,
    generatedAt: formatGeneratedAt(generatedAt),
    totalParts,
    total: `${trip.total.total} €`,
    estimated: !trip.total.allLive,
    progress: allBooked ? "Tout est réservé, bon concert !" : `${done} sur ${count} réservé${done > 1 ? "s" : ""}`,
    progressRatio: count > 0 ? done / count : 0,
    progressHint: allBooked ? "Garde ta feuille de route pour le jour J." : "Commence par l'aller : les places partent le plus vite.",
    scheduleNote: legs.some((leg) => leg.indicative) ? SCHEDULE_NOTE : null,
    legs,
    hotel,
    dayTripNote: trip.sameDay && !trip.withHotel ? DAY_TRIP_NOTE : null,
    roadmap,
  };
}
