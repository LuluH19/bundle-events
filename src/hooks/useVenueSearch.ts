"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import type { Location, Step, Venue, VenuePickSource } from "@/src/types";
import type { DateSelection } from "@/src/components/DateRangePicker";
import { localIsoDate } from "@/src/utils/date";
import { captureEvent } from "@/src/lib/consent";
import { eventArriveBy, eventTripDates } from "@/src/utils/places";
import { venueProvider } from "@/src/utils/analytics";
import { cachedAddressSearch, cachedEventSearch, searchAddresses, searchEvents } from "@/src/services/events";
import { mergeVenueSuggestions } from "@/src/utils/venue-suggestions";
import { parseVenueLink } from "@/src/utils/venue-link";

const VENUE_SEARCH_MIN_CHARS = 2;
const VENUE_SEARCH_DEBOUNCE_MS = 150;

export function useVenueSearch(
  step: Step,
  uuid: string | undefined,
  onChange: (venue: Location | null, dates?: DateSelection) => void,
) {
  const [venueSearch, setVenueSearch] = useState("");
  const [venueEvents, setVenueEvents] = useState<Venue[]>([]);
  const [venueAddresses, setVenueAddresses] = useState<Venue[]>([]);
  const [venueSearching, setVenueSearching] = useState(false);
  const [venueManual, setVenueManual] = useState(false);
  const venueMetaRef = useRef<{ city: string; provider: string } | null>(null);
  const [searchFailed, setSearchFailed] = useState(false);
  const venueResults = useMemo(
    () => venueManual ? venueAddresses : mergeVenueSuggestions(venueEvents, venueAddresses, venueSearch),
    [venueManual, venueEvents, venueAddresses, venueSearch],
  );

  useEffect(() => {
    const q = venueSearch.trim();
    if (q.length < VENUE_SEARCH_MIN_CHARS) return;
    const needEvents = !venueManual && !cachedEventSearch(q);
    const needAddresses = !cachedAddressSearch(q);
    if (!needEvents && !needAddresses) return;
    const controller = new AbortController();
    const live = () => !controller.signal.aborted;
    function failed(): Venue[] {
      if (live()) setSearchFailed(true);
      return [];
    }
    const t = setTimeout(() => {
      if (needAddresses) {
        searchAddresses(q)
          .catch(failed)
          .then((r) => {
            if (!live()) return;
            setVenueAddresses(r);
            if (venueManual) setVenueSearching(false);
          });
      }
      if (needEvents) {
        searchEvents(q, controller.signal)
          .catch(failed)
          .then((r) => {
            if (!live()) return;
            setVenueEvents(r);
            setVenueSearching(false);
          });
      }
    }, VENUE_SEARCH_DEBOUNCE_MS);
    return () => {
      controller.abort();
      clearTimeout(t);
    };
  }, [venueSearch, venueManual]);

  const handleVenueSearchChange = (val: string) => {
    if (val !== venueSearch) setSearchFailed(false);
    setVenueSearch(val);
    const q = val.trim();
    if (q.length < VENUE_SEARCH_MIN_CHARS) {
      setVenueEvents([]);
      setVenueAddresses([]);
      setVenueSearching(false);
      return;
    }
    const events = cachedEventSearch(q);
    const addresses = cachedAddressSearch(q);
    if (events) setVenueEvents(events);
    if (addresses) setVenueAddresses(addresses);
    setVenueSearching(venueManual ? !addresses : !events);
  };

  function resetSearch() {
    setSearchFailed(false);
    setVenueSearch("");
    setVenueEvents([]);
    setVenueAddresses([]);
    setVenueSearching(false);
  }

  function changeManual(manual: boolean) {
    setVenueManual(manual);
    resetSearch();
  }

  const handlePickVenue = (v: Venue, source: VenuePickSource) => {
    const provider = venueProvider(v.id);
    venueMetaRef.current = { city: v.city, provider };
    captureEvent("venue_selected", { source, venue_provider: provider, city: v.city, has_date: Boolean(v.dateLabel) });
    const now = new Date();
    const eventDates = eventTripDates(v.startDate, v.endDate, localIsoDate(now));
    const dates = eventDates ? {
      ...eventDates,
      arriveBy: eventArriveBy(v.startDate, v.startTime, eventDates.checkin, now),
      leaveAfter: "",
    } : undefined;
    onChange({
      id: v.id, name: v.name, coords: v.coords, type: "venue",
      address: v.address, startDate: v.startDate, endDate: v.endDate,
    }, dates);
    resetSearch();
  };

  const pickLinkedVenue = useEffectEvent((linked: Venue) => handlePickVenue(linked, "events_page"));
  useEffect(() => {
    if (step !== "home" || uuid) return;
    const linked = parseVenueLink(window.location.search);
    if (!linked) return;
    window.history.replaceState(null, "", "/");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- consume the initial URL once, after hydration
    pickLinkedVenue(linked);
  }, [step, uuid]);

  function clearVenue() {
    venueMetaRef.current = null;
    changeManual(false);
    onChange(null);
  }

  return {
    venueMetaRef, searchFailed,
    fields: {
      venueSearch, venueResults, venueSearching, venueManual,
      setVenueSearch: handleVenueSearchChange,
      onVenueManual: changeManual,
      onPickVenue: handlePickVenue,
      onClearVenue: clearVenue,
    },
  };
}
