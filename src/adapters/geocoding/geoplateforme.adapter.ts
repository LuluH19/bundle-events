import type { GeocodingResult, LatLng } from "@/src/types";
import { geoplateformeConfig } from "@/src/config";
import { withTimeoutSignal } from "@/src/utils/abort";

interface AddressFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    label: string;
    name?: string;
    city?: string;
    postcode?: string;
    context?: string;
    type?: string;
  };
}

export function mapAddressFeature(f: AddressFeature): GeocodingResult {
  const { label, name, city, postcode, context, type } = f.properties;
  const locality = [postcode, city].filter(Boolean).join(" ");
  const isTown = type === "municipality" || !name || name === city;
  return {
    displayName: isTown ? [city ?? label, postcode].filter(Boolean).join(", ") : [name, locality].filter(Boolean).join(", "),
    address: [isTown ? "" : locality, context].filter(Boolean).join(", ") || label,
    coords: { lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] },
    type: type ?? "",
  };
}

async function get(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<AddressFeature[]> {
  const { signal: combined, cleanup } = withTimeoutSignal(signal, geoplateformeConfig.timeoutMs);
  try {
    const res = await fetch(`${geoplateformeConfig.baseUrl}/${path}?${new URLSearchParams(params)}`, {
      signal: combined,
    });
    if (!res.ok) throw new Error(`Géoplateforme error: ${res.status}`);
    const data: { features?: AddressFeature[] } = await res.json();
    return data.features ?? [];
  } finally {
    cleanup();
  }
}

function isValidFeature(f: AddressFeature | undefined): f is AddressFeature {
  const coords = f?.geometry?.coordinates;
  return (
    Boolean(f?.properties) &&
    Array.isArray(coords) &&
    coords.length >= 2 &&
    Number.isFinite(coords[0]) &&
    Number.isFinite(coords[1])
  );
}

export async function searchAddresses(query: string, signal?: AbortSignal): Promise<GeocodingResult[]> {
  const features = await get("search", { q: query, limit: "5", index: "address", autocomplete: "1" }, signal);
  return features.filter(isValidFeature).map(mapAddressFeature);
}

export async function reverseAddress(coords: LatLng): Promise<string | null> {
  const [f] = await get("reverse", { lon: String(coords.lng), lat: String(coords.lat), limit: "1", index: "address" });
  return f?.properties?.label ?? null;
}
