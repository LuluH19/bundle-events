"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import type { BundleSnapshot, HotelMapItem, Location, TripPreference } from "@/src/types";
import type { TripCache } from "@/src/utils/trip-cache";
import { addDaysIso, dateOnly, isSameDayTrip } from "@/src/utils/date";
import { restoredHotelOptIn, stayNights } from "@/src/utils/trip";
import { pickHotel } from "@/src/utils/algorithms/recommend";
import { captureEvent } from "@/src/lib/consent";

interface HotelSearchParams {
  cached: TripCache | null;
  venue: Location | null;
  checkin: string;
  checkout: string;
  roundTrip: boolean;
  preference: TripPreference | null;
  onManualChoice: () => void;
  onRemove: () => void;
}

export function useHotelSearch({ cached, venue, checkin, checkout, roundTrip, preference, onManualChoice, onRemove }: HotelSearchParams) {
  const snap = cached?.snapshot;
  const [hotelRadius, setHotelRadius] = useState(10);
  const [hotelResults, setHotelResults] = useState<HotelMapItem[]>(cached?.hotelResults ?? []);
  const [hotelFetching, setHotelFetching] = useState(false);
  const [hotelError, setHotelError] = useState("");
  const [selectedHotel, setSelectedHotel] = useState<HotelMapItem | null>(snap?.selectedHotel ?? null);
  const [hotelOptIn, setHotelOptIn] = useState(() => (snap ? restoredHotelOptIn(snap) : false));
  const hotelsKeyRef = useRef(cached?.hotelsKey ?? "");

  const sameDay = isSameDayTrip(roundTrip, checkin, checkout);
  const withHotel = !sameDay || hotelOptIn;
  const stayCheckout = useMemo(() => {
    if (!checkin) return "";
    if (roundTrip && checkout && !sameDay) return dateOnly(checkout);
    return addDaysIso(checkin, 1);
  }, [checkin, checkout, roundTrip, sameDay]);
  const dayTrip = sameDay && !hotelOptIn;
  const returnDate = roundTrip ? (sameDay && hotelOptIn ? stayCheckout : dateOnly(checkout)) : "";
  const nights = stayNights(checkin, stayCheckout);
  const hotelLoading = hotelFetching && !!venue && !!checkin && withHotel;

  const chooseDefault = useEffectEvent((list: HotelMapItem[], location: Location) => {
    const next = pickHotel(list, location.coords, preference ?? "fast", hotelRadius);
    setSelectedHotel((prev) => prev ?? next);
  });

  useEffect(() => {
    if (!venue || !checkin || !stayCheckout || !withHotel) return;
    const key = `${venue.coords.lat},${venue.coords.lng}|${dateOnly(checkin)}|${dateOnly(stayCheckout)}`;
    if (hotelsKeyRef.current === key) return;
    let cancelled = false;
    const controller = new AbortController();
    const params = new URLSearchParams({
      lat: String(venue.coords.lat),
      lng: String(venue.coords.lng),
      radius: "50",
      checkin: dateOnly(checkin),
      checkout: dateOnly(stayCheckout),
    });
    const t = setTimeout(() => {
      setHotelFetching(true);
      fetch(`/api/hotels/search?${params}`, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status))))
        .then((data: HotelMapItem[]) => {
          if (cancelled) return;
          const list = Array.isArray(data) ? data : [];
          if (list.length) hotelsKeyRef.current = key;
          setHotelResults(list);
          setHotelError(list.length ? "" : "Aucun hôtel trouvé autour de la salle.");
          chooseDefault(list, venue);
        })
        .catch(() => {
          if (!cancelled) {
            setHotelResults([]);
            setHotelError("La recherche d'hôtels a échoué. Réessaie dans un instant.");
          }
        })
        .finally(() => {
          if (!cancelled) setHotelFetching(false);
        });
    }, 400);
    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(t);
    };
  }, [venue, checkin, stayCheckout, withHotel]);

  function restore(snapshot: BundleSnapshot) {
    const optIn = restoredHotelOptIn(snapshot);
    const keepHotel = !isSameDayTrip(snapshot.roundTrip, snapshot.checkin, snapshot.checkout) || optIn;
    setSelectedHotel(keepHotel ? snapshot.selectedHotel : null);
    setHotelOptIn(optIn);
    setHotelFetching(!!(snapshot.venue && snapshot.checkin && keepHotel));
  }

  function reset() {
    setSelectedHotel(null);
    setHotelResults([]);
    setHotelError("");
    hotelsKeyRef.current = "";
  }

  function changeDates(nextSameDay: boolean) {
    reset();
    if (nextSameDay) setHotelOptIn(false);
  }

  function changeVenue(next: Location | null) {
    reset();
    if (next) setHotelFetching(withHotel);
  }

  function applyPreference(p: TripPreference) {
    const next = withHotel ? pickHotel(hotelResults, venue?.coords ?? null, p, hotelRadius) : null;
    if (!next || next.id === selectedHotel?.id) return false;
    setSelectedHotel(next);
    return true;
  }

  const handleChooseHotel = (h: HotelMapItem) => {
    captureEvent("hotel_selected", { has_price: Boolean(h.pricePerNight), has_rating: Boolean(h.stars || h.rating) });
    setHotelOptIn(true);
    setSelectedHotel(h);
    onManualChoice();
  };

  const handleAddHotel = () => {
    captureEvent("hotel_opt_in", { enabled: true });
    setHotelOptIn(true);
    if (selectedHotel) return;
    const next = venue && hotelResults.length ? pickHotel(hotelResults, venue.coords, preference ?? "fast", hotelRadius) : null;
    if (next) {
      setSelectedHotel(next);
      return;
    }
    hotelsKeyRef.current = "";
    setHotelFetching(true);
  };

  const handleRemoveHotel = () => {
    captureEvent("hotel_opt_in", { enabled: false });
    setHotelOptIn(false);
    setSelectedHotel(null);
    setHotelFetching(false);
    onRemove();
  };

  return {
    sameDay, withHotel, stayCheckout, dayTrip, returnDate, nights, hotelOptIn,
    selectedHotel, hotelLoading, hotelError,
    restore, changeDates, changeVenue, applyPreference,
    onAddHotel: handleAddHotel, onRemoveHotel: handleRemoveHotel,
    panel: {
      hotels: hotelResults, selectedHotel, hotelRadius, onHotelRadius: setHotelRadius,
      hotelLoading, hotelError, onChooseHotel: handleChooseHotel,
    },
    getCache: () => ({ hotelResults, hotelsKey: hotelsKeyRef.current }),
  };
}
