"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { DepartureSuggestion, HomeAddress, Location } from "@/src/types";
import { captureEvent } from "@/src/lib/consent";
import { reverseGeocode, searchLocation } from "@/src/services/geocoding";
import { getCurrentCoords, isGeolocationGranted } from "@/src/utils/geolocation";
import { useSession } from "@/src/hooks/useCurrentUser";

const homeSuggestion = (home: HomeAddress): DepartureSuggestion => ({
  displayName: home.label, address: home.address, coords: home.coords,
});

export function useDepartureSearch(allowAutofill: boolean, departure: Location | null, onChange: (value: Location | null) => void) {
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState("");
  const departureTouchedRef = useRef(false);
  const departureFromGeoRef = useRef(false);
  const session = useSession();
  const homeAddress = session?.user?.home ?? null;
  const [depSearch, setDepSearch] = useState("");
  const [response, setResponse] = useState<{ query: string; results: DepartureSuggestion[] | null } | null>(null);
  const searching = !departure && depSearch.trim().length >= 3 && response?.query !== depSearch;
  const searchFailed = !departure && response?.query === depSearch && response.results === null;

  useEffect(() => {
    if (depSearch.trim().length < 3 || departure) return;
    let cancelled = false;
    const controller = new AbortController();
    const t = setTimeout(async () => {
      try {
        const results = await searchLocation(depSearch, controller.signal);
        if (cancelled) return;
        setResponse({ query: depSearch, results: results.map(({ displayName, address, coords }) => ({ displayName, address, coords })) });
      } catch {
        if (!cancelled) setResponse({ query: depSearch, results: null });
      }
    }, 150);
    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(t);
    };
  }, [depSearch, departure]);

  function changeQuery(value: string) {
    departureTouchedRef.current = true;
    setGeoError("");
    setDepSearch(value);
    if (value.length < 3) setResponse(null);
    if (departure) onChange(null);
  }

  function select(r: DepartureSuggestion, source: string) {
    captureEvent("departure_selected", { source });
    onChange({ id: `dep-${Date.now()}`, name: r.displayName.split(",")[0], coords: r.coords, type: "departure", address: r.address });
    setDepSearch(r.displayName);
    setResponse(null);
  }

  const selectRef = useRef(select);
  useEffect(() => {
    selectRef.current = select;
  });

  const handleUseMyPosition = async (source: "button" | "auto" = "button") => {
    if (source === "button") departureTouchedRef.current = true;
    setLocating(true);
    setGeoError("");
    try {
      const coords = await getCurrentCoords();
      const label = await reverseGeocode(coords);
      if (source === "auto" && departureTouchedRef.current) return;
      departureFromGeoRef.current = source === "auto";
      selectRef.current({ displayName: label, address: label, coords }, source === "auto" ? "geolocation_auto" : "geolocation");
    } catch {
      if (source === "button") setGeoError("Position indisponible : autorise la localisation dans ton navigateur, ou tape ton adresse.");
    } finally {
      setLocating(false);
    }
  };

  const autoLocate = useEffectEvent(() => void handleUseMyPosition("auto"));
  const autoLocateRef = useRef(false);
  useEffect(() => {
    if (!allowAutofill || departure || autoLocateRef.current) return;
    autoLocateRef.current = true;
    isGeolocationGranted().then((granted) => {
      if (granted && !departureTouchedRef.current) autoLocate();
    });
  }, [allowAutofill, departure]);

  const handlePickDeparture = (r: DepartureSuggestion, source: "search" | "home_address" | "home_address_auto" = "search") => {
    departureTouchedRef.current = true;
    departureFromGeoRef.current = false;
    select(r, source);
  };

  const pickHome = useEffectEvent((home: HomeAddress) => handlePickDeparture(homeSuggestion(home), "home_address_auto"));
  useEffect(() => {
    if (!allowAutofill || !homeAddress || departureTouchedRef.current) return;
    if (departure && !departureFromGeoRef.current) return;
    pickHome(homeAddress);
  }, [allowAutofill, homeAddress, departure]);

  function clearDeparture() {
    departureTouchedRef.current = true;
    setDepSearch("");
    setResponse(null);
    onChange(null);
  }

  return {
    searching, searchFailed,
    fields: {
      depSearch, depResults: response?.results ?? [], homeAddress, locating, geoError,
      setDepSearch: changeQuery,
      onPickDeparture: handlePickDeparture,
      onClearDeparture: clearDeparture,
      onUseMyPosition: () => void handleUseMyPosition("button"),
      onUseHome: () => {
        if (homeAddress) handlePickDeparture(homeSuggestion(homeAddress), "home_address");
      },
    },
  };
}
