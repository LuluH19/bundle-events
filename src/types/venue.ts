import { LatLng } from "./latlng";

export type EventStatus = "scheduled" | "cancelled" | "postponed" | "rescheduled" | "movedOnline";

export type EventAttendance = "offline" | "online" | "mixed";

/** Optional event details returned by the provider, used for the Event JSON-LD on /evenements. */
export interface EventDetails {
  venueName?: string;
  description?: string;
  /** https only. */
  image?: string;
  /** Ticketing page, https only. */
  url?: string;
  status?: EventStatus;
  attendance?: EventAttendance;
  performers?: string[];
  organizer?: string;
  price?: { min: number; currency: string };
}

export interface Venue {
  id: string;
  name: string;
  address: string;
  coords: LatLng;
  city: string;
  capacity?: number;
  dateLabel?: string;
  startDate?: string;
  startTime?: string;
  endDate?: string;
  details?: EventDetails;
}
