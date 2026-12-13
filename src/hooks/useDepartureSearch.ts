"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { DepartureSuggestion, HomeAddress, Location, Step } from "@/src/types";
import { captureEvent } from "@/src/lib/consent";
import { reverseGeocode, searchLocation } from "@/src/services/geocoding";
import { getCurrentCoords, isGeolocationGranted } from "@/src/utils/geolocation";
import { useSession } from "@/src/hooks/useCurrentUser";

const homeSuggestion = (home: HomeAddress): DepartureSuggestion => ({
  displayName: home.label, address: home.address, coords: home.coords,
});

export function useDepartureSearch(step: Step, departure: Location | null, onChange: (value: Location | null) => void) {
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState("");
  const departureTouchedRef = useRef(false);
  const departureFromGeoRef = useRef(false);
  const session = useSession();
  const homeAddress = session?.user?.home ?? null;
  const [depSearch, setDepSearch] = useState("");
  const [depResults, setDepResults] = useState<DepartureSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);

  useEffect(() => {
    if (!depSearch.trim() || departure) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const results = await searchLocation(depSearch);
        if (!cancelled) setDepResults(results.map(({ displayName, address, coords }) => ({ displayName, address, coords })));
      } catch {
        if (cancelled) return;
        setSearchFailed(true);
        setDepResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [depSearch, departure]);

  function changeQuery(value: string) {
    departureTouchedRef.current = true;
    setGeoError("");
    if (value !== depSearch || departure) {
      setSearchFailed(false);
      setSearching(!!value.trim());
    }
    setDepSearch(value);
    if (value.length < 3) setDepResults([]);
    if (departure) onChange(null);
  }

  function select(r: DepartureSuggestion, source: string) {
    captureEvent("departure_selected", { source });
    onChange({ id: `dep-${Date.now()}`, name: r.displayName.split(",")[0], coords: r.coords, type: "departure", address: r.address });
    setDepSearch(r.displayName);
    setDepResults([]);
    setSearching(false);
    setSearchFailed(false);
  }

  // A venue can be chosen while geolocation is still pending.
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
    if (step !== "home" || departure || autoLocateRef.current) return;
    autoLocateRef.current = true;
    isGeolocationGranted().then((granted) => {
      if (granted && !departureTouchedRef.current) autoLocate();
    });
  }, [step, departure]);

  const handlePickDeparture = (r: DepartureSuggestion, source: "search" | "home_address" | "home_address_auto" = "search") => {
    departureTouchedRef.current = true;
    departureFromGeoRef.current = false;
    select(r, source);
  };

  const pickHome = useEffectEvent((home: HomeAddress) => handlePickDeparture(homeSuggestion(home), "home_address_auto"));
  useEffect(() => {
    if (step !== "home" || !homeAddress || departureTouchedRef.current) return;
    if (departure && !departureFromGeoRef.current) return;
    pickHome(homeAddress);
  }, [step, homeAddress, departure]);

  function clearDeparture() {
    departureTouchedRef.current = true;
    setDepSearch("");
    setSearching(false);
    setSearchFailed(false);
    onChange(null);
  }

  return {
    searching, searchFailed,
    fields: {
      depSearch, depResults, homeAddress, locating, geoError,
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
