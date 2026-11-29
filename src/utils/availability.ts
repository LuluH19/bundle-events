import type { HotelMapItem, RouteOption } from "@/src/types";
import { availabilityConfig } from "@/src/config/availability";
import { bookableSpans } from "@/src/utils/algorithms/price";

export type Availability = "available" | "confirm" | "none";

const CLOCK_SKEW_MS = 60 * 1000;

export function isFreshCheck(checkedAt: string | undefined, now = Date.now(), maxAgeMs = availabilityConfig.maxAgeMs): boolean {
  if (!checkedAt) return false;
  const at = Date.parse(checkedAt);
  if (!Number.isFinite(at)) return false;
  const age = now - at;
  return age >= -CLOCK_SKEW_MS && age <= maxAgeMs;
}

export function hotelAvailability(hotel: HotelMapItem, now = Date.now()): Exclude<Availability, "none"> {
  return hotel.pricePerNight && isFreshCheck(hotel.availabilityCheckedAt, now) ? "available" : "confirm";
}

export function optionAvailability(option: RouteOption, now = Date.now()): Availability {
  if (!bookableSpans(option).length) return "none";
  return isFreshCheck(option.quote?.availabilityCheckedAt, now) ? "available" : "confirm";
}

export function bookableHotels(hotels: HotelMapItem[], now = Date.now()): HotelMapItem[] {
  if (!hotels.some((h) => hotelAvailability(h, now) === "available")) return hotels;
  return hotels.filter((h) => !(h.source === "liteapi" && !h.pricePerNight));
}

export function partnerNames(providers: (string | undefined)[]): string {
  return [...new Set(providers.filter((p): p is string => !!p))].join(" / ");
}
