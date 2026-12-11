import type { LatLng } from "@/src/types";

export interface StationExit {
  id: string;
  label: string;
  coords: LatLng;
}

export function formatStationExit(tags: { name?: string; ref?: string } | undefined): string | null {
  if (!tags) return null;
  const name = tags.name?.trim();
  const ref = tags.ref?.trim();
  if (ref && name) {
    if (name.toLowerCase().includes(ref.toLowerCase())) return name;
    return `Sortie ${ref} – ${name}`;
  }
  if (name) return name;
  if (ref) return `Sortie ${ref}`;
  return null;
}

function sqDist(a: LatLng, b: LatLng): number {
  const cosLat = Math.cos((a.lat * Math.PI) / 180);
  const dx = (a.lng - b.lng) * cosLat;
  const dy = a.lat - b.lat;
  return dx * dx + dy * dy;
}

export function pickNearestExit(exits: StationExit[], target?: LatLng | null): StationExit | null {
  if (exits.length === 0) return null;
  if (!target || (target.lat === 0 && target.lng === 0)) return exits[0];
  let best = exits[0];
  let bestDist = sqDist(best.coords, target);
  for (let i = 1; i < exits.length; i++) {
    const d = sqDist(exits[i].coords, target);
    if (d < bestDist) {
      best = exits[i];
      bestDist = d;
    }
  }
  return best;
}

