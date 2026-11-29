import type { GeocodingResult, Venue } from "@/src/types";
import { dedupeVenues } from "@/src/utils/algorithms/venue-dedupe";
import { looksLikeAddress } from "@/src/utils/places";

export const ADDRESS_ID_PREFIX = "addr-";
export const VENUE_SUGGESTIONS_MAX = 8;
export const ADDRESS_SUGGESTIONS_MIN = 3;

export function addressVenue(r: GeocodingResult): Venue {
  const name = r.displayName.split(",")[0].trim() || r.address;
  return {
    id: `${ADDRESS_ID_PREFIX}${r.coords.lat.toFixed(5)},${r.coords.lng.toFixed(5)}`,
    name,
    address: r.address || r.displayName,
    coords: r.coords,
    city: "",
  };
}

export function mergeVenueSuggestions(events: Venue[], addresses: Venue[], query = "", max = VENUE_SUGGESTIONS_MAX): Venue[] {
  if (looksLikeAddress(query)) return dedupeVenues([...addresses, ...events]).slice(0, max);
  const places = dedupeVenues(events);
  const extra = dedupeVenues([...places, ...addresses]).slice(places.length);
  const addressSlots = Math.min(extra.length, ADDRESS_SUGGESTIONS_MIN);
  return [...places.slice(0, max - addressSlots), ...extra].slice(0, max);
}
