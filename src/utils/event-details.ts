import type { EventDetails } from "@/src/types";

/** Longest provider description kept on a Venue (and in the Event JSON-LD). */
export const EVENT_DESCRIPTION_MAX_LENGTH = 300;

/** Drops empty fields so a Venue carries only what the provider really gave; undefined when nothing is left. */
export function compactEventDetails(details: EventDetails): EventDetails | undefined {
  const entries = Object.entries(details).filter(([, value]) =>
    Array.isArray(value) ? value.length > 0 : value !== undefined && value !== ""
  );
  return entries.length > 0 ? (Object.fromEntries(entries) as EventDetails) : undefined;
}
