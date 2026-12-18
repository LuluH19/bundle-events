import type { LatLng, GeocodingResult } from "@/src/types";
import { geoplateformeConfig } from "@/src/config/geoplateforme";
import { mapboxConfig } from "@/src/config/mapbox";
import { nominatimConfig } from "@/src/config/nominatim";
import { reverseAddress, searchAddresses } from "@/src/adapters/geocoding/geoplateforme.adapter";
import { withTimeoutSignal } from "@/src/utils/abort";
import { firstSuccess } from "@/src/utils/fallback";

interface MapboxFeature {
  properties: {
    full_address?: string;
    name?: string;
    place_formatted?: string;
    feature_type?: string;
  };
  geometry: { coordinates: [number, number] };
}

interface NominatimPlace {
  display_name: string;
  name?: string;
  lat: string;
  lon: string;
  addresstype?: string;
}

async function searchMapbox(query: string, signal?: AbortSignal): Promise<GeocodingResult[]> {
  if (!mapboxConfig.token) return [];
  const params = new URLSearchParams({
    q: query,
    access_token: mapboxConfig.token,
    language: mapboxConfig.defaultLanguage,
    country: "FR",
    limit: "5",
    types: "address,place,street,locality",
  });
  const { signal: combined, cleanup } = withTimeoutSignal(signal, geoplateformeConfig.timeoutMs);
  try {
    const res = await fetch(`${mapboxConfig.baseUrl}/forward?${params}`, { signal: combined });
    if (!res.ok) throw new Error(`Mapbox Geocoding error: ${res.status}`);
    const data: { features?: MapboxFeature[] } = await res.json();
    return (data.features ?? []).map((f) => ({
      displayName: f.properties.full_address || f.properties.name || "",
      address: f.properties.full_address || f.properties.place_formatted || "",
      coords: { lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] },
      type: f.properties.feature_type || "",
    }));
  } finally {
    cleanup();
  }
}

async function searchNominatim(query: string, signal?: AbortSignal): Promise<GeocodingResult[]> {
  const params = new URLSearchParams({
    q: query,
    format: "jsonv2",
    countrycodes: nominatimConfig.countryCodes,
    "accept-language": "fr",
    limit: "5",
  });
  const { signal: combined, cleanup } = withTimeoutSignal(signal, geoplateformeConfig.timeoutMs);
  try {
    const res = await fetch(`${nominatimConfig.baseUrl}/search?${params}`, { signal: combined });
    if (!res.ok) throw new Error(`Nominatim error: ${res.status}`);
    const data: NominatimPlace[] = await res.json();
    return data.flatMap((p) => {
      const lat = parseFloat(p.lat);
      const lng = parseFloat(p.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        return [];
      }
      return [{
        displayName: p.display_name,
        address: p.display_name,
        coords: { lat, lng },
        type: p.addresstype ?? "",
      }];
    });
  } finally {
    cleanup();
  }
}

export async function searchLocation(query: string, signal?: AbortSignal): Promise<GeocodingResult[]> {
  if (!query.trim()) return [];
  const steps: Array<{ name: string; run: () => Promise<GeocodingResult[]> }> = [
    { name: "geoplateforme", run: () => searchAddresses(query, signal) },
    ...(mapboxConfig.token ? [{ name: "mapbox", run: () => searchMapbox(query, signal) }] : []),
    { name: "nominatim", run: () => searchNominatim(query, signal) },
  ];

  let succeeded = false;
  let lastError: unknown = null;
  let value: GeocodingResult[] = [];

  for (const step of steps) {
    if (signal?.aborted) {
      throw signal.reason instanceof Error ? signal.reason : new DOMException("The operation was aborted.", "AbortError");
    }
    try {
      const results = await step.run();
      succeeded = true;
      if (results.length > 0) {
        value = results;
        break;
      }
    } catch (err) {
      if (signal?.aborted) throw err;
      lastError = err;
    }
  }

  if (!succeeded && lastError !== null) throw lastError;

  const seen = new Set<string>();
  return value.filter((r) => {
    const key = `${r.displayName}|${r.address}`.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function reverseMapbox(coords: LatLng): Promise<string> {
  if (!mapboxConfig.token) throw new Error("Mapbox token missing");
  const params = new URLSearchParams({
    longitude: String(coords.lng),
    latitude: String(coords.lat),
    access_token: mapboxConfig.token,
    language: mapboxConfig.defaultLanguage,
    limit: "1",
  });
  const res = await fetch(`${mapboxConfig.baseUrl}/reverse?${params}`, {
    signal: AbortSignal.timeout(geoplateformeConfig.timeoutMs),
  });
  if (!res.ok) throw new Error(`Mapbox reverse error: ${res.status}`);
  const data: { features?: MapboxFeature[] } = await res.json();
  const label = data.features?.[0]?.properties?.full_address;
  if (!label) throw new Error("Mapbox reverse: no result");
  return label;
}

export async function reverseGeocode(coords: LatLng): Promise<string> {
  const fallback = `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`;
  try {
    const { value } = await firstSuccess([
      {
        name: "geoplateforme",
        run: async () => {
          const label = await reverseAddress(coords);
          if (!label) throw new Error("Géoplateforme reverse: no result");
          return label;
        },
      },
      { name: "mapbox", run: () => reverseMapbox(coords) },
    ]);
    return value;
  } catch {
    return fallback;
  }
}
