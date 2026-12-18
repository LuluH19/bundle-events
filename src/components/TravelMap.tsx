"use client";

import { memo, useEffect, useRef, useState } from "react";
import type { GeoJSONSource, Map as EngineMap, MapGeoJSONFeature, MapMouseEvent, Marker } from "maplibre-gl";
import type { Location, TravelMapProps } from "@/src/types";
import { segmentColor } from "@/src/utils/constants/transport";
import { loadMapEngine, type MapEngine } from "@/src/lib/map-engine";
import { escapeHtml } from "@/src/utils/format";

const MARKER_COLORS: Record<string, string> = {
  departure: "#0e3c60",
  venue: "#d23f24",
  hotel: "#16153a",
};

const ROUTE_LAYER_STYLES: ReadonlyArray<{ id: string; kind: string; dash?: number[] }> = [
  { id: "route-solid", kind: "solid" },
  { id: "route-plane", kind: "plane", dash: [2, 2] },
  { id: "route-train", kind: "train", dash: [3, 2] },
  { id: "route-walking", kind: "walking", dash: [1, 2] },
];

function dashKindFor(mode: string, localMode?: string): string {
  if (localMode) return "solid";
  if (mode === "plane" || mode === "train" || mode === "walking") return mode;
  return "solid";
}

const EMPTY_FC = { type: "FeatureCollection" as const, features: [] };

function locationKey(loc: Location | null): string {
  return loc ? `${loc.coords.lat},${loc.coords.lng}|${loc.name}` : "";
}

function buildBoundsKey(
  departure: Location | null,
  venue: Location | null,
  hotel: Location | null,
  route: TravelMapProps["route"],
  fitPadding: number,
): string {
  const locPart = [departure, venue, hotel]
    .map((l) => (l ? `${l.coords.lat},${l.coords.lng}` : ""))
    .join(";");
  const routePart = route
    ? route.segments
        .map((seg) => {
          const first = seg.coordinates[0];
          const last = seg.coordinates[seg.coordinates.length - 1];
          return `${seg.coordinates.length}:${first ? `${first[0]},${first[1]}` : ""}-${last ? `${last[0]},${last[1]}` : ""}`;
        })
        .join("|")
    : "";
  return `${locPart}#${routePart}#${fitPadding}`;
}

const TravelMap = memo(function TravelMap({
  departure,
  venue,
  hotel,
  route,
  hotelResults,
  selectedHotelId,
  onHotelSelect,
  hotelRadius,
  showHotels,
  fitPadding = 90,
}: TravelMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<EngineMap | null>(null);
  const [engine, setEngine] = useState<MapEngine | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const markersRef = useRef<Record<string, { marker: Marker; key: string }>>({});
  const hotelLayersReady = useRef(false);
  const radiusLayersReady = useRef(false);
  const routeLayersReady = useRef(false);
  const lastBoundsKeyRef = useRef("");
  const lastHotelBoundsKeyRef = useRef("");
  const onHotelSelectRef = useRef(onHotelSelect);
  useEffect(() => {
    onHotelSelectRef.current = onHotelSelect;
  }, [onHotelSelect]);

  // ── Init map + ResizeObserver ──
  useEffect(() => {
    let cancelled = false;
    let map: EngineMap | null = null;
    let observer: ResizeObserver | null = null;
    let rafId: number | null = null;

    loadMapEngine()
      .then((loaded) => {
        if (cancelled || !containerRef.current || mapRef.current) return;
        const { lib } = loaded;
        const container = containerRef.current;
        map = new lib.Map({
          container,
          style: loaded.style,
          center: [2.3522, 46.6],
          zoom: 4.6,
          attributionControl: false,
        });
        map.addControl(new lib.NavigationControl({ showCompass: false }), "top-right");
        map.addControl(new lib.ScaleControl({ unit: "metric", maxWidth: 100 }), "bottom-left");
        map.addControl(new lib.AttributionControl({ compact: true }), "bottom-right");
        mapRef.current = map;

        if (typeof ResizeObserver !== "undefined") {
          observer = new ResizeObserver(() => {
            if (rafId !== null) return;
            rafId = requestAnimationFrame(() => {
              rafId = null;
              mapRef.current?.resize();
            });
          });
          observer.observe(container);
        }

        map.on("load", () => {
          if (cancelled) return;
          containerRef.current
            ?.querySelectorAll(".maplibregl-compact-show, .mapboxgl-compact-show")
            .forEach((el) => el.classList.remove("maplibregl-compact-show", "mapboxgl-compact-show"));
          setMapReady(true);
        });
        setEngine(loaded);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      observer?.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
      for (const entry of Object.values(markersRef.current)) entry.marker.remove();
      markersRef.current = {};
      map?.remove();
      mapRef.current = null;
      hotelLayersReady.current = false;
      radiusLayersReady.current = false;
      routeLayersReady.current = false;
      lastBoundsKeyRef.current = "";
      lastHotelBoundsKeyRef.current = "";
      setMapReady(false);
    };
  }, []);

  // ── Markers + fit bounds (only recreate changed markers; only fit when bounds change) ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !engine) return;
    const { lib } = engine;

    const sync = (key: string, loc: Location | null) => {
      const nextKey = locationKey(loc);
      const existing = markersRef.current[key];
      if (existing && existing.key === nextKey) return;

      existing?.marker.remove();
      delete markersRef.current[key];
      if (!loc) return;

      const labelText = key === "departure" ? "Départ" : key === "venue" ? "Arrivée" : key === "hotel" ? "Hôtel" : "";

      const el = document.createElement("div");
      el.style.cssText = `
        display: flex;
        flex-direction: column;
        align-items: center;
        filter: drop-shadow(0 2px 8px rgba(0,17,58,0.25));
        cursor: pointer;
      `;

      const labelEl = document.createElement("div");
      labelEl.style.cssText = `
        background: ${MARKER_COLORS[key]};
        color: #ffffff;
        font-size: 10px;
        font-weight: 700;
        padding: 3px 8px;
        border-radius: 4px;
        font-family: system-ui, -apple-system, sans-serif;
        white-space: nowrap;
        margin-bottom: 5px;
        border: 1px solid rgba(255,255,255,0.2);
        text-transform: uppercase;
        letter-spacing: 0.5px;
        pointer-events: none;
      `;
      labelEl.innerText = labelText;
      el.appendChild(labelEl);

      const dotEl = document.createElement("div");
      dotEl.style.cssText = `
        width: 14px;
        height: 14px;
        background: ${MARKER_COLORS[key]};
        border: 3px solid #ffffff;
        border-radius: 50%;
        box-shadow: 0 1px 3px rgba(0,0,0,0.2);
      `;
      el.appendChild(dotEl);

      const marker = new lib.Marker({ element: el, anchor: "bottom", offset: [0, 7] })
        .setLngLat([loc.coords.lng, loc.coords.lat])
        .setPopup(
          new lib.Popup({ offset: [0, -28], closeButton: false }).setHTML(
            `<strong style="color:#16153a">${escapeHtml(loc.name)}</strong>`,
          ),
        )
        .addTo(map);
      markersRef.current[key] = { marker, key: nextKey };
    };

    sync("departure", departure);
    sync("venue", venue);
    sync("hotel", hotel);

    if (showHotels) {
      lastBoundsKeyRef.current = "";
      return;
    }

    const boundsKey = buildBoundsKey(departure, venue, hotel, route, fitPadding);
    if (boundsKey === lastBoundsKeyRef.current) return;
    lastBoundsKeyRef.current = boundsKey;

    const locs = [departure, venue, hotel].filter(Boolean) as Location[];
    if (locs.length === 1) {
      map.flyTo({ center: [locs[0].coords.lng, locs[0].coords.lat], zoom: 12 });
    } else if (locs.length > 1) {
      const bounds = new lib.LngLatBounds();
      locs.forEach((l) => bounds.extend([l.coords.lng, l.coords.lat]));
      route?.segments.forEach((seg) => seg.coordinates.forEach(([lat, lng]) => bounds.extend([lng, lat])));
      map.fitBounds(bounds, { padding: fitPadding, maxZoom: 13.5, duration: 800 });
    }
  }, [engine, departure, venue, hotel, route, showHotels, fitPadding]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !engine || !showHotels || !venue) {
      lastHotelBoundsKeyRef.current = "";
      return;
    }
    const key = `${venue.coords.lat},${venue.coords.lng}|${hotelRadius}`;
    if (key === lastHotelBoundsKeyRef.current) return;
    lastHotelBoundsKeyRef.current = key;

    const lng = venue.coords.lng;
    const lat = venue.coords.lat;
    const dx = hotelRadius / (111.32 * Math.cos((lat * Math.PI) / 180));
    const dy = hotelRadius / 110.574;
    const bounds = new engine.lib.LngLatBounds([lng - dx, lat - dy], [lng + dx, lat + dy]);
    map.fitBounds(bounds, { padding: 64, duration: 600 });
  }, [engine, showHotels, venue, hotelRadius]);

  // ── Layer (a): Hotels GeoJSON source setData ──
  useEffect(() => {
    const map = mapRef.current;
    const lib = engine?.lib;
    if (!map || !lib || !mapReady) return;

    if (!hotelLayersReady.current) {
      map.addSource("hotels", { type: "geojson", data: EMPTY_FC });
      map.addLayer({
        id: "hotels-circle",
        type: "circle",
        source: "hotels",
        filter: ["!=", ["get", "id"], ""],
        paint: {
          "circle-radius": 7,
          "circle-color": "#16153a",
          "circle-stroke-color": "#fff",
          "circle-stroke-width": 2,
        },
      });
      map.addLayer({
        id: "hotels-circle-selected",
        type: "circle",
        source: "hotels",
        filter: ["==", ["get", "id"], ""],
        paint: {
          "circle-radius": 10,
          "circle-color": "#d23f24",
          "circle-stroke-color": "#fff",
          "circle-stroke-width": 3,
        },
      });

      const click = (e: MapMouseEvent & { features?: MapGeoJSONFeature[] }) => {
        const p = e.features?.[0]?.properties;
        if (!p) return;
        onHotelSelectRef.current({
          id: p.id,
          name: p.name,
          locationName: p.locationName,
          coords: { lat: p.lat, lng: p.lng },
          stars: p.stars || undefined,
          pricePerNight: p.pricePerNight || undefined,
          currency: p.currency || undefined,
          photo: p.photo || undefined,
        });
      };
      const popup = new lib.Popup({ closeButton: false, closeOnClick: false, offset: 12 });
      for (const layer of ["hotels-circle", "hotels-circle-selected"]) {
        map.on("click", layer, click);
        map.on("mouseenter", layer, (e) => {
          map.getCanvas().style.cursor = "pointer";
          const p = e.features?.[0]?.properties;
          if (!p) return;
          const price = p.pricePerNight
            ? `<br/><span style="color:#a8321a;font-weight:600">${escapeHtml(p.currency || "€")}${escapeHtml(p.pricePerNight)}/nuit</span>`
            : "";
          popup
            .setLngLat([p.lng, p.lat])
            .setHTML(`<strong style="color:#16153a">${escapeHtml(p.name)}</strong>${price}`)
            .addTo(map);
        });
        map.on("mouseleave", layer, () => {
          map.getCanvas().style.cursor = "";
          popup.remove();
        });
      }
      hotelLayersReady.current = true;
    }

    const features = (showHotels ? hotelResults : []).map((h) => ({
      type: "Feature" as const,
      properties: {
        id: h.id,
        name: h.name,
        locationName: h.locationName,
        lat: h.coords.lat,
        lng: h.coords.lng,
        stars: h.stars || 0,
        pricePerNight: h.pricePerNight || 0,
        currency: h.currency || "€",
        photo: h.photo || "",
      },
      geometry: { type: "Point" as const, coordinates: [h.coords.lng, h.coords.lat] },
    }));
    (map.getSource("hotels") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features,
    });
  }, [engine, mapReady, showHotels, hotelResults]);

  // ── Layer (a2): Selected hotel filter (no GeoJSON rebuild) ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !hotelLayersReady.current) return;
    const selected = selectedHotelId ?? "";
    map.setFilter("hotels-circle", ["!=", ["get", "id"], selected]);
    map.setFilter("hotels-circle-selected", ["==", ["get", "id"], selected]);
  }, [mapReady, selectedHotelId]);

  // ── Layer (b): Radius GeoJSON source setData (reuse source/layers) ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    if (!radiusLayersReady.current) {
      map.addSource("radius", { type: "geojson", data: EMPTY_FC });
      map.addLayer({ id: "radius-fill", type: "fill", source: "radius", paint: { "fill-color": "#d23f24", "fill-opacity": 0.06 } });
      map.addLayer({
        id: "radius-line",
        type: "line",
        source: "radius",
        paint: { "line-color": "#d23f24", "line-width": 1.5, "line-opacity": 0.45, "line-dasharray": [3, 3] },
      });
      radiusLayersReady.current = true;
    }

    const source = map.getSource("radius") as GeoJSONSource | undefined;
    if (!source) return;

    if (showHotels && venue) {
      const c = [venue.coords.lng, venue.coords.lat];
      const dx = hotelRadius / (111.32 * Math.cos((c[1] * Math.PI) / 180));
      const dy = hotelRadius / 110.574;
      const ring: [number, number][] = [];
      for (let i = 0; i <= 64; i++) {
        const a = (i / 64) * 2 * Math.PI;
        ring.push([c[0] + dx * Math.cos(a), c[1] + dy * Math.sin(a)]);
      }
      source.setData({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } });
    } else {
      source.setData(EMPTY_FC);
    }
  }, [mapReady, showHotels, venue, hotelRadius]);

  // ── Layer (c): Journey route layers (single persistent source + data-driven paint) ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    if (!routeLayersReady.current) {
      map.addSource("route", { type: "geojson", data: EMPTY_FC });
      for (const spec of ROUTE_LAYER_STYLES) {
        map.addLayer({
          id: spec.id,
          type: "line",
          source: "route",
          filter: ["==", ["get", "dashKind"], spec.kind],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": ["get", "color"],
            "line-width": ["get", "width"],
            "line-opacity": 0.9,
            ...(spec.dash ? { "line-dasharray": spec.dash } : {}),
          },
        });
      }
      routeLayersReady.current = true;
    }

    const source = map.getSource("route") as GeoJSONSource | undefined;
    if (!source) return;

    if (!route || route.segments.length === 0) {
      source.setData(EMPTY_FC);
      return;
    }

    source.setData({
      type: "FeatureCollection",
      features: route.segments.map((seg) => ({
        type: "Feature" as const,
        properties: {
          color: segmentColor(seg) ?? "#16153a",
          width: seg.mode === "walking" ? 3 : 4,
          dashKind: dashKindFor(seg.mode, seg.localMode),
        },
        geometry: {
          type: "LineString" as const,
          coordinates: seg.coordinates.map(([lat, lng]) => [lng, lat]),
        },
      })),
    });
  }, [mapReady, route]);

  return <div ref={containerRef} className="h-full w-full" />;
});

export default TravelMap;
