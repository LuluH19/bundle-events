import { expect, it } from "vitest";
import { fastestLocalJourney } from "@/src/adapters/sncf-transit.adapter";
import { removeEmptySegments } from "@/src/utils/algorithms/empty-segments";
import { dropTrailingWait, mergeSegments } from "@/src/utils/algorithms/segments";
import { bookableSpans, spanDepartureAt } from "@/src/utils/algorithms/price";
import { getLegTiming } from "@/src/utils/algorithms/timed-segments";
import type { RouteOption, RouteSegment } from "@/src/types";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LegFacts } from "@/src/components/trip/Leg";
import { sncfConfig } from "@/src/config/sncf";
import { LOCAL_TRANSIT_CLIENT_TIMEOUT_MS } from "@/src/services/transit";

const station = { name: "Lille", coords: { lat: 50.63, lng: 3.07 } };
const walk: RouteSegment = {
  from: station, to: station, mode: "walking", distanceKm: 0.02, durationMinutes: 0.24, access: true, coordinates: [],
};

it("ignore l’attente de référence et relie à pied deux arrêts sans tracé piéton", () => {
  const from = { name: "Gare de Lyon", stop_point: { coord: { lat: "48.844", lon: "2.373" } } };
  const to = { name: "Bercy", coord: { lat: "48.84", lon: "2.38" } };
  const end = { name: "Accor Arena", address: { coord: { lat: "48.8388", lon: "2.3786" } } };
  const geojson = { coordinates: [[2.373, 48.844], [2.38, 48.84]] as [number, number][] };
  const ride = { type: "public_transport", duration: 60, from, to, geojson,
    display_informations: { commercial_mode: "Métro", label: "14" } };
  const sections = [
    { type: "street_network", mode: "walking", duration: 0 },
    { type: "waiting", duration: 180 },
    { type: "transfer", from, to: from, duration: 120 },
    ride,
    { type: "crow_fly", from: to, to: end, duration: 240 },
    { type: "waiting", duration: 60 },
  ];
  const result = fastestLocalJourney([{ sections }]);
  expect(result.map(s => s.label)).toContain("Métro 14");
  expect(result.at(-1)?.coordinates).toEqual([[48.84, 2.38], [48.8388, 2.3786]]);
  expect(result.at(-1)?.waitTimeMinutes).toBeUndefined();
  expect(fastestLocalJourney([{ sections: [{ ...ride, geojson: undefined }] }])).toEqual([]);
});

it("nettoie les accès qui arrondissent à zéro sans supprimer une attente", () => {
  const bus: RouteSegment = { ...walk, mode: "bus", localMode: "bus", durationMinutes: 12, distanceKm: 2 };
  const transfer = { ...walk, durationMinutes: 0, waitTimeMinutes: 4 };
  expect(mergeSegments(removeEmptySegments([walk, bus, transfer]))).toEqual([bus, transfer]);
});

it("conserve l’attente avant le vol et cherche le prix du jour du décollage après minuit", () => {
  const segments: RouteSegment[] = [
    { ...walk, mode: "train", localMode: "rer", durationMinutes: 30, waitTimeMinutes: 5 },
    { ...walk, access: false, mode: "plane", durationMinutes: 90 },
    { ...walk, durationMinutes: 10 },
  ];
  const option: RouteOption = {
    id: "plane-transit", mode: "plane", accessMode: "transit", durationMin: 245, distanceKm: 600, price: 99,
    route: { segments, totalDistanceKm: 600, totalDurationMinutes: 245, isMultimodal: true },
  };
  const timing = getLegTiming({ option, date: "2026-12-16", arriveBy: "02:30" });
  expect(timing.segments[0].waitTimeMinutes).toBe(95);
  expect(timing.arrivalTime).toBe("2026-12-16T02:30:00");
  expect(spanDepartureAt(option, bookableSpans(option)[0], { iso: "2026-12-16T02:30", represents: "arrival" }))
    .toBe("2026-12-16T00:30");
});

it("ignore l’attente avant le premier bus même après une marche jusqu’à l’arrêt", () => {
  const home = { name: "Domicile", coord: { lat: "48.85", lon: "2.35" } };
  const stop = { name: "Arrêt", stop_point: { coord: { lat: "48.851", lon: "2.351" } } };
  const end = { name: "Gare", stop_point: { coord: { lat: "48.86", lon: "2.36" } } };
  const result = fastestLocalJourney([{ sections: [
    { type: "street_network", mode: "walking", duration: 120, from: home, to: stop },
    { type: "waiting", duration: 480 },
    { type: "public_transport", duration: 900, from: stop, to: end,
      geojson: { coordinates: [[2.351, 48.851], [2.36, 48.86]] as [number, number][] },
      display_informations: { commercial_mode: "Bus", label: "91" } },
  ] }]);
  expect(result.map(s => s.waitTimeMinutes ?? 0)).toEqual([0, 0]);
});

it("ne laisse pas d’attente après l’arrivée quand la dernière marche est supprimée", () => {
  const metro: RouteSegment = { ...walk, mode: "train", localMode: "metro", durationMinutes: 1, distanceKm: 1, waitTimeMinutes: 2 };
  const segments = dropTrailingWait(mergeSegments(removeEmptySegments([metro, walk])));
  expect(segments).toHaveLength(1);
  expect(segments[0].waitTimeMinutes).toBeUndefined();
  expect(metro.waitTimeMinutes).toBe(2);
});

it("le serveur abandonne SNCF avant que le navigateur n’abandonne le serveur", () => {
  expect(sncfConfig.transitTimeoutMs).toBeLessThan(LOCAL_TRANSIT_CLIENT_TIMEOUT_MS);
});

it("l’en-tête du trajet reprend les attentes du détail horodaté", () => {
  const option: RouteOption = {
    id: "plane-transit", mode: "plane", accessMode: "transit", durationMin: 245, distanceKm: 600, price: 99,
    route: { segments: [{ ...walk, mode: "plane", access: false, durationMinutes: 90, distanceKm: 600, waitTimeMinutes: 5 }],
      totalDistanceKm: 600, totalDurationMinutes: 245, isMultimodal: false },
  };
  const html = renderToStaticMarkup(createElement(LegFacts, { option, totalWaitMinutes: 115 }));
  expect(html).toContain("1h55 d&#x27;attente");
  expect(renderToStaticMarkup(createElement(LegFacts, { option }))).toContain("5 min d&#x27;attente");
});
