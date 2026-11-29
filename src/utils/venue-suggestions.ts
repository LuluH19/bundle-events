import type { GeocodingResult, Venue } from "@/src/types";
import { dedupeVenues } from "@/src/utils/algorithms/venue-dedupe";
import { isTownType } from "@/src/utils/places";
import type { TopCity } from "@/src/utils/constants/top-cities";

export const ADDRESS_ID_PREFIX = "addr-";
export const VENUE_SUGGESTIONS_MAX = 8;

export function addressVenue(r: GeocodingResult): Venue {
  const name = r.displayName.split(",")[0].trim() || r.address;
  return {
    id: `${ADDRESS_ID_PREFIX}${r.coords.lat.toFixed(5)},${r.coords.lng.toFixed(5)}`,
    name,
    address: r.address || r.displayName,
    coords: r.coords,
    city: "",
    ...(isTownType(r.type) ? { precision: "city" as const } : {}),
  };
}

export function cityVenue(c: TopCity): Venue {
  return {
    id: `${ADDRESS_ID_PREFIX}${c.coords.lat.toFixed(5)},${c.coords.lng.toFixed(5)}`,
    name: c.name,
    address: `${c.postcode} ${c.name}`,
    coords: c.coords,
    city: c.name,
    precision: "city",
  };
}

export function mergeVenueSuggestions(events: Venue[], addresses: Venue[], max = VENUE_SUGGESTIONS_MAX): Venue[] {
  return dedupeVenues([...events, ...addresses]).slice(0, max);
}
