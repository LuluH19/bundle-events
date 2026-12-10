import { HotelMapItem, Location } from "@/src/types";
import { haversineDistance } from "./algorithms/geodesic";

export function getHotelDistance(h: HotelMapItem, venue: Location | null): number | null {
  if (!venue) return null;
  return haversineDistance(h.coords, venue.coords);
}
