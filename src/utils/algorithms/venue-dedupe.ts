import type { Venue } from "@/src/types";
import { haversineDistance } from "./geodesic";

const SAME_PLACE_KM = 2;

/** Lowercase, strip accents/diacritics, unfold ligatures and curly apostrophes, collapse spaces ("Parc Astérix" ≡ "parc-asterix"). */
export function normalizeName(s: string): string {
  return (s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .replace(/[\u2018\u2019`]/g, "'")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function isInCity(venue: Venue, city: string): boolean {
  const c = normalizeName(city);
  const vc = normalizeName(venue.city);
  return vc === c || vc.startsWith(`${c} `);
}

const isPlace = (v: Venue) => v.id.startsWith("poi-") || v.id.startsWith("osm-");

interface VenueEntry {
  v: Venue;
  norm: string;
  place: boolean;
}

const MAX_LAT_DELTA = 0.02;

function isClose(a: Venue, b: Venue, maxKm: number): boolean {
  if (Math.abs(a.coords.lat - b.coords.lat) > MAX_LAT_DELTA) return false;
  return haversineDistance(a.coords, b.coords) < maxKm;
}

function isSameEntry(a: VenueEntry, b: VenueEntry): boolean {
  if (a.norm === b.norm) {
    return isClose(a.v, b.v, a.place && b.place ? SAME_PLACE_KM : 0.05);
  }
  // Fuzzy match only between place sources (Mapbox/OSM), never between events:
  // distinct events can have nested titles ("Concert" / "Concert de jazz").
  if (!a.place || !b.place) return false;
  if (!a.norm || !b.norm) return false;
  if (!a.norm.includes(b.norm) && !b.norm.includes(a.norm)) return false;
  return isClose(a.v, b.v, SAME_PLACE_KM);
}

function toEntry(v: Venue): VenueEntry {
  return { v, norm: normalizeName(v.name), place: isPlace(v) };
}

function addEntry(e: VenueEntry, byNorm: Map<string, VenueEntry[]>, keptPlaces: VenueEntry[]): void {
  const bucket = byNorm.get(e.norm);
  if (bucket) bucket.push(e);
  else byNorm.set(e.norm, [e]);
  if (e.place) keptPlaces.push(e);
}

function isDuplicateEntry(e: VenueEntry, byNorm: Map<string, VenueEntry[]>, keptPlaces: VenueEntry[]): boolean {
  const sameNorm = byNorm.get(e.norm);
  if (sameNorm?.some((k) => isClose(k.v, e.v, k.place && e.place ? SAME_PLACE_KM : 0.05))) {
    return true;
  }
  if (!e.place) return false;
  return keptPlaces.some((k) => k.norm !== e.norm && isSameEntry(k, e));
}

/** Keeps the first of each group of venues describing the same place. */
export function dedupeVenues(venues: Venue[]): Venue[] {
  const entries = venues.map(toEntry);
  const byNorm = new Map<string, VenueEntry[]>();
  const keptPlaces: VenueEntry[] = [];
  const kept: Venue[] = [];
  for (const e of entries) {
    if (isDuplicateEntry(e, byNorm, keptPlaces)) continue;
    addEntry(e, byNorm, keptPlaces);
    kept.push(e.v);
  }
  return kept;
}

/** Filters `candidates` against already-deduplicated `existing` venues without re-deduping `existing`. */
export function dedupeVenuesAgainst(existing: Venue[], candidates: Venue[]): Venue[] {
  const byNorm = new Map<string, VenueEntry[]>();
  const keptPlaces: VenueEntry[] = [];
  for (const v of existing) addEntry(toEntry(v), byNorm, keptPlaces);
  const kept: Venue[] = [];
  for (const e of candidates.map(toEntry)) {
    if (isDuplicateEntry(e, byNorm, keptPlaces)) continue;
    addEntry(e, byNorm, keptPlaces);
    kept.push(e.v);
  }
  return kept;
}

/** 0 = exact name, 1 = prefix, 2 = word prefix, 3 = substring, 4 = matched elsewhere (city, address). */
function relevance(v: Venue, q: string): number {
  const name = normalizeName(v.name);
  if (name === q) return 0;
  if (name.startsWith(q)) return 1;
  if (name.split(" ").some((w) => w.startsWith(q))) return 2;
  if (name.includes(q)) return 3;
  return 4;
}

/** Sorts by how well the name matches the query; stable, so source order breaks ties. */
export function rankVenues(venues: Venue[], query: string): Venue[] {
  const q = normalizeName(query);
  return venues
    .map((v, i) => ({ v, i, r: relevance(v, q) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.v);
}
