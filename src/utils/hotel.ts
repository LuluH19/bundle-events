import { HotelMapItem, Location } from "@/src/types";
import { haversineDistance } from "./algorithms/geodesic";

export function getHotelDistance(h: HotelMapItem, venue: Location | null): number | null {
  if (!venue) return null;
  return haversineDistance(h.coords, venue.coords);
}

export function walkingMinutes(km: number): number {
  return Math.max(1, Math.round((km / 4.8) * 60));
}

function normalizeHotelName(name: string): string {
  return (name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function deduplicateHotels(liteapi: HotelMapItem[], overpass: HotelMapItem[]): HotelMapItem[] {
  const result: HotelMapItem[] = [...liteapi];
  const usedCoords = new Set(liteapi.map((h) => `${h.coords.lat.toFixed(4)},${h.coords.lng.toFixed(4)}`));
  const normalizedLiteapi = liteapi.map((lh) => ({
    lat: lh.coords.lat,
    lng: lh.coords.lng,
    cosLat: Math.cos((lh.coords.lat * Math.PI) / 180),
    norm: normalizeHotelName(lh.name),
  }));

  for (const osmHotel of overpass) {
    const coordKey = `${osmHotel.coords.lat.toFixed(4)},${osmHotel.coords.lng.toFixed(4)}`;
    // Skip if a LiteAPI or previously kept hotel is at the same coordinates (~11m precision)
    if (usedCoords.has(coordKey)) continue;

    const n2 = normalizeHotelName(osmHotel.name);

    // Check name similarity with nearby LiteAPI hotels
    const isDuplicate = normalizedLiteapi.some((lh) => {
      if (Math.abs(lh.lat - osmHotel.coords.lat) > 0.002) return false;
      const dist = Math.sqrt(
        ((lh.lat - osmHotel.coords.lat) * 111000) ** 2 +
          ((lh.lng - osmHotel.coords.lng) * 111000 * lh.cosLat) ** 2
      );
      if (dist > 200) return false; // >200m apart = different
      const n1 = lh.norm;
      if (n1.length === 0 || n2.length === 0) return false;
      return n1 === n2 || n1.includes(n2) || n2.includes(n1);
    });

    if (!isDuplicate) {
      usedCoords.add(coordKey);
      result.push(osmHotel);
    }
  }

  return result;
}
