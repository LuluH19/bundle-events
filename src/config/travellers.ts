/**
 * Travellers a bundle is priced and booked for. Train, bus and plane fares are
 * for one adult, so the hotel rate (LiteAPI) and the Booking.com link use the
 * same count: otherwise the price we show and the one on Booking.com differ (#139).
 * Client-safe: no secret here.
 */
export const travellersConfig = {
  adults: 1,
} as const;
