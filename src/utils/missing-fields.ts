import type { ComposeState, MissingContext, MissingField, SearchTarget } from "@/src/types";

/** Id of the region that reads the missing fields above the search card. */
export const MISSING_NOTICE_ID = "search-missing";

/** Characters a search field needs before it lists suggestions. */
export const SEARCH_MIN_CHARS = 2;

/**
 * What still blocks « Voir mon voyage », in the order of the search card.
 * Empty exactly when `departure && venue && checkin && (!roundTrip || checkout)`;
 * a one-way trip never asks for a return date.
 */
export function missingFields({ departure, venue, checkin, checkout, roundTrip }: ComposeState): MissingField[] {
  const missing: MissingField[] = [];
  if (!departure) missing.push("departure");
  if (!venue) missing.push("venue");
  if (!checkin) missing.push("checkin");
  else if (roundTrip && !checkout) missing.push("checkout");
  return missing;
}

export function searchTarget(field: MissingField): SearchTarget {
  return field === "checkin" || field === "checkout" ? "dates" : field;
}

export function missingTargets(fields: MissingField[]): SearchTarget[] {
  return [...new Set(fields.map(searchTarget))];
}

export function missingFieldMessage(field: MissingField, { departureQuery, venueQuery, venueManual, roundTrip }: MissingContext): string {
  switch (field) {
    case "departure":
      // The departure list always offers « Utiliser ma position », so typed text has suggestions.
      return departureQuery.trim() ? "Choisis ton lieu de départ dans les suggestions." : "Indique ton lieu de départ.";
    case "venue":
      if (venueQuery.trim().length >= SEARCH_MIN_CHARS) return venueManual ? "Choisis une adresse dans les suggestions." : "Choisis un événement dans les suggestions.";
      return venueManual ? "Indique l'adresse de ton événement." : "Indique ton événement.";
    case "checkin":
      return roundTrip ? "Choisis tes dates." : "Choisis ta date.";
    case "checkout":
      return "Choisis ta date de retour.";
  }
}

export function missingFieldsMessage(fields: MissingField[], context: MissingContext): string {
  return fields.map((f) => missingFieldMessage(f, context)).join(" ");
}

/** Targets flagged by the last blocked submit that are still missing. */
export function pendingTargets(flagged: SearchTarget[], missing: MissingField[]): SearchTarget[] {
  const targets = missingTargets(missing);
  return flagged.filter((t) => targets.includes(t));
}

/** Notice above the search card: only the flagged fields that are still missing. */
export function missingNotice(flagged: SearchTarget[], missing: MissingField[], context: MissingContext): string {
  return missingFieldsMessage(
    missing.filter((f) => flagged.includes(searchTarget(f))),
    context,
  );
}
