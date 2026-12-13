import type { ReactNode } from "react";
import type { FlightInfo, HomeAddress, HotelMapItem, LatLng, Location, RouteOption, TrainJourney, Venue } from "./index";
import type { BookedState, BookingKey, TripPreference, TripTotal } from "./trip";
import type { Step } from "./step";
import type { MissingField } from "./search";

export type PanelKind = "outbound" | "return" | "hotel" | "dates";

/** Where a venue was picked from, sent as `source` on the `venue_selected` analytics event. */
export type VenuePickSource = "search" | "manual" | "home_ideas" | "events_page";

export interface DepartureSuggestion {
  displayName: string;
  address: string;
  coords: LatLng;
}

export interface TripSummary {
  departure: Location | null;
  venue: Location | null;
  dateLabel: string;
  checkin: string;
  stayCheckout: string;
  returnDate: string;
  roundTrip: boolean;
  sameDay: boolean;
  withHotel: boolean;
  nights: number;
  outbound: RouteOption | null;
  ret: RouteOption | null;
  hotel: HotelMapItem | null;
  preference: TripPreference | null;
  total: TripTotal;
  outboundTrains: TrainJourney[];
  returnTrains: TrainJourney[];
  outboundFlights: FlightInfo[];
  returnFlights: FlightInfo[];
  optionsLoading: boolean;
  pricesLoading: boolean;
  hotelLoading: boolean;
  hotelError: string;
  arriveBy?: string;
  leaveAfter?: string;
}

export interface TripViewProps {
  trip: TripSummary;
  onGo: (s: Step) => void;
  onOpenPanel: (p: PanelKind) => void;
  onPreference: (p: TripPreference) => void;
  onAddHotel: () => void;
  onRemoveHotel: () => void;
  onShare?: () => void;
}

export interface BookViewProps {
  bundleId: string | null;
  trip: TripSummary;
  booked: BookedState;
  onToggleBooked: (key: BookingKey) => void;
  onGo: (s: Step) => void;
  onOpenPanel: (p: PanelKind) => void;
  onShare: () => void;
  onAddHotel: () => void;
  onRemoveHotel: () => void;
}

export interface HomeViewProps {
  departure: Location | null;
  venue: Location | null;
  depSearch: string;
  setDepSearch: (v: string) => void;
  depResults: DepartureSuggestion[];
  onPickDeparture: (r: DepartureSuggestion) => void;
  onClearDeparture: () => void;
  onUseMyPosition: () => void;
  homeAddress: HomeAddress | null;
  onUseHome: () => void;
  locating: boolean;
  geoError: string;
  venueSearch: string;
  setVenueSearch: (v: string) => void;
  venueResults: Venue[];
  venueSearching: boolean;
  venueError: string;
  venueManual: boolean;
  onVenueManual: (manual: boolean) => void;
  /** `category`: the « Des idées de sortie » filter (id, or `Tout`), sent only for `home_ideas` picks. */
  onPickVenue: (v: Venue, source: VenuePickSource, category?: string) => void;
  onClearVenue: () => void;
  dateLabel: string;
  onOpenDates: () => void;
  roundTrip: boolean;
  /** What still blocks « Voir mon voyage » (`missingFields`, src/utils/missing-fields.ts). */
  missingFields: MissingField[];
  composing: boolean;
  onCompose: () => void;
  initialIdeas?: Venue[];
  heroBackground?: ReactNode;
}
