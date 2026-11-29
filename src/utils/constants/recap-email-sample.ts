import type { BundleSnapshot, RouteOption } from "@/src/types";

const PARIS = { name: "Paris Gare de Lyon", coords: { lat: 48.8443, lng: 2.3744 } };
const LYON = { name: "Lyon Part-Dieu", coords: { lat: 45.7606, lng: 4.8593 } };
const HOME = { name: "12 rue de la Roquette", coords: { lat: 48.8545, lng: 2.3737 } };
const ARENA = { name: "LDLC Arena", coords: { lat: 45.7238, lng: 4.9472 } };

function trainOption(id: string, from: typeof HOME, to: typeof ARENA, out: boolean): RouteOption {
  const [a, b] = out ? [PARIS, LYON] : [LYON, PARIS];
  return {
    id,
    mode: "train",
    durationMin: 165,
    distanceKm: 470,
    price: 49,
    quote: { amount: 49, source: "live", provider: "Trainline" },
    route: {
      totalDistanceKm: 470,
      totalDurationMinutes: 165,
      isMultimodal: true,
      segments: [
        { from, to: a, mode: "walking", coordinates: [], distanceKm: 1.2, durationMinutes: 15, access: true },
        { from: a, to: b, mode: "train", coordinates: [], distanceKm: 460, durationMinutes: 120, label: "TGV INOUI" },
        { from: b, to, mode: "bus", coordinates: [], distanceKm: 9, durationMinutes: 30, access: true },
      ],
    },
  };
}

export const RECAP_EMAIL_SAMPLE_UUID = "00000000-0000-4000-8000-000000000000";

export const RECAP_EMAIL_SAMPLE: BundleSnapshot = {
  departure: { id: "dep-sample", name: HOME.name, coords: HOME.coords, type: "departure", address: "12 rue de la Roquette, 75011 Paris" },
  venue: { id: "venue-sample", name: "Concert à la LDLC Arena", coords: ARENA.coords, type: "venue", address: "Avenue Simone Veil, 69150 Décines-Charpieu" },
  checkin: "2026-12-12",
  checkout: "2026-12-13",
  roundTrip: true,
  outboundOption: trainOption("out-sample", HOME, ARENA, true),
  returnOption: trainOption("ret-sample", ARENA, HOME, false),
  selectedHotel: {
    id: "hotel-sample",
    name: "Hôtel des Canuts",
    locationName: "Décines-Charpieu",
    coords: { lat: 45.7689, lng: 4.9585 },
    pricePerNight: 78,
    currency: "EUR",
  },
  arriveBy: "18:00",
  leaveAfter: "10:00",
};
