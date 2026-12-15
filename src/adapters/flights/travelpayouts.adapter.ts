import type { FlightInfo } from "@/src/types";
import { toLocalIso } from "@/src/utils/date";

/**
 * Travelpayouts sends departure_at with an offset ("2026-12-17T07:15:00+01:00"). The timeline wants
 * the airport's local time without offset, and a flight with an unreadable time or price is dropped.
 * Runs after the cache, so payloads cached in the older format are fixed too.
 */
export function normalizeFlights(flights: unknown): FlightInfo[] {
  if (!Array.isArray(flights)) return [];
  return flights.flatMap((f: Partial<FlightInfo>) => {
    const departureAt = toLocalIso(f?.departureAt);
    if (!departureAt || typeof f.price !== "number" || !Number.isFinite(f.price)) return [];
    const duration = Number(f.durationMinutes);
    return [{ ...f, departureAt, durationMinutes: Number.isFinite(duration) && duration > 0 ? duration : 0 } as FlightInfo];
  });
}
