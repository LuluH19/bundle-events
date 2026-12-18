import type * as maplibregl from "maplibre-gl";
import { mapboxConfig } from "@/src/config/mapbox";
import { mapConfig } from "@/src/config/map";

export type MapLib = typeof maplibregl;

export interface MapEngine {
  name: "maplibre" | "mapbox";
  lib: MapLib;
  style: string;
}

let enginePromise: Promise<MapEngine> | null = null;

async function styleReachable(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(mapConfig.styleCheckTimeoutMs) });
    return res.ok;
  } catch {
    return false;
  }
}

async function maplibreEngine(): Promise<MapEngine> {
  const [lib] = await Promise.all([import("maplibre-gl"), import("maplibre-gl/dist/maplibre-gl.css")]);
  return { name: "maplibre", lib, style: mapConfig.openFreeMapStyleUrl };
}

async function mapboxEngine(): Promise<MapEngine> {
  const [mapboxModule] = await Promise.all([import("mapbox-gl"), import("mapbox-gl/dist/mapbox-gl.css")]);
  const mapbox = mapboxModule.default;
  mapbox.accessToken = mapboxConfig.token;
  return { name: "mapbox", lib: mapbox as unknown as MapLib, style: mapboxConfig.styleUrl };
}

function mapboxStyleApiUrl(): string {
  const path = mapboxConfig.styleUrl.replace("mapbox://styles/", "");
  return `https://api.mapbox.com/styles/v1/${path}?access_token=${encodeURIComponent(mapboxConfig.token)}`;
}

async function resolveEngine(): Promise<MapEngine> {
  if (mapboxConfig.token) {
    // Download the Mapbox bundle in parallel with the style reachability check to avoid a serial waterfall.
    const reachability = styleReachable(mapboxStyleApiUrl());
    const mapboxPromise = mapboxEngine().catch(() => null);
    if (await reachability) {
      const loaded = await mapboxPromise;
      if (loaded) return loaded;
    }
  }
  return maplibreEngine();
}

export function loadMapEngine(): Promise<MapEngine> {
  enginePromise ??= resolveEngine().catch((err) => {
    enginePromise = null;
    throw err;
  });
  return enginePromise;
}
