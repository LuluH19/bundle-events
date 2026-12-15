/** A value that still blocks « Voir mon voyage » on the search card. */
export type MissingField = "departure" | "venue" | "checkin" | "checkout";

/** Field of the search card that a missing value points to: its DOM id. */
export type SearchTarget = "departure" | "venue" | "dates";

export interface ComposeState {
  departure: unknown;
  venue: unknown;
  checkin: string;
  checkout: string;
  roundTrip: boolean;
}

export interface MissingContext {
  /** Text typed in #departure, kept while no suggestion is picked. */
  departureQuery: string;
  /** Text typed in #venue, kept while no suggestion is picked. */
  venueQuery: string;
  venueManual: boolean;
  roundTrip: boolean;
}
