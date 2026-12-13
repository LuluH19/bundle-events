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
import { instrumentVenueSearch } from "@/src/utils/venue-search-analytics";
import { runVenueSearch, VENUE_SEARCH_DEBOUNCE_MS, VENUE_SEARCH_MIN_CHARS } from "@/src/utils/venue-search";
import { parseVenueLink } from "@/src/utils/venue-link";

export function useVenueSearch(
  step: Step,
  uuid: string | undefined,
  onChange: (venue: Location | null, dates?: DateSelection) => void,
) {
  const [venueSearch, setVenueSearch] = useState("");
  const [venueEvents, setVenueEvents] = useState<Venue[]>([]);
  const [venueAddresses, setVenueAddresses] = useState<Venue[]>([]);
  const [venueSearching, setVenueSearching] = useState(false);
  const [venueError, setVenueError] = useState("");
  const [venueManual, setVenueManual] = useState(false);
  const venueReqIdRef = useRef(0);
  const venueMetaRef = useRef<{ city: string; provider: string } | null>(null);
  const searchFailed = Boolean(venueError);
  const venueResults = useMemo(
    () => venueManual ? venueAddresses : mergeVenueSuggestions(venueEvents, venueAddresses, venueSearch),
    [venueManual, venueEvents, venueAddresses, venueSearch],
  );

  const trimmedVenueSearch = venueSearch.trim();

  useEffect(() => {
    if (trimmedVenueSearch.length < VENUE_SEARCH_MIN_CHARS) return;
    const needEvents = !venueManual && !cachedEventSearch(trimmedVenueSearch);
    const needAddresses = !cachedAddressSearch(trimmedVenueSearch);
    if (!needEvents && !needAddresses) return;
    const reqId = ++venueReqIdRef.current;
    const controller = new AbortController();
    const isCurrent = () => !controller.signal.aborted && venueReqIdRef.current === reqId;
    const t = setTimeout(() => {
      const tracked = instrumentVenueSearch({
        cachedEventSearch,
        cachedAddressSearch,
        searchEvents,
        searchAddresses,
        mergeSuggestions: mergeVenueSuggestions,
      }, { query: trimmedVenueSearch, manual: venueManual, signal: controller.signal, capture: captureEvent });
      void runVenueSearch({
        query: trimmedVenueSearch,
        manual: venueManual,
        signal: controller.signal,
        isCurrent,
        deps: tracked.deps,
        onUpdate: ({ events, addresses, searching, error }) => {
          setVenueEvents(events);
          setVenueAddresses(addresses);
          setVenueSearching(searching);
          setVenueError(error);
        },
      });
      tracked.report();
    }, VENUE_SEARCH_DEBOUNCE_MS);
    return () => {
      controller.abort();
      clearTimeout(t);
    };
  }, [trimmedVenueSearch, venueManual]);

  const handleVenueSearchChange = (val: string) => {
    const prev = venueSearch.trim();
    const q = val.trim();
    setVenueSearch(val);
    if (q === prev) return;
    venueReqIdRef.current += 1;
    setVenueError("");
    if (q.length < VENUE_SEARCH_MIN_CHARS) {
      setVenueEvents([]);
      setVenueAddresses([]);
      setVenueSearching(false);
      return;
    }
    const events = venueManual ? undefined : cachedEventSearch(q);
    const addresses = cachedAddressSearch(q);
    setVenueEvents(events ?? []);
    setVenueAddresses(addresses ?? []);
    if (venueManual) {
      setVenueSearching(addresses === undefined);
    } else {
      setVenueSearching(events === undefined || (events.length === 0 && addresses === undefined));
    }
  };

  function resetSearch() {
    venueReqIdRef.current += 1;
    setVenueSearch("");
    setVenueEvents([]);
    setVenueAddresses([]);
    setVenueSearching(false);
    setVenueError("");
  }

  function changeManual(manual: boolean) {
    setVenueManual(manual);
    resetSearch();
  }

  const handlePickVenue = (v: Venue, source: VenuePickSource, category?: string) => {
    const provider = venueProvider(v.id);
    venueMetaRef.current = { city: v.city, provider };
    captureEvent("venue_selected", { source, venue_provider: provider, city: v.city, has_date: Boolean(v.dateLabel), ...(category ? { category } : {}) });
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
      venueSearch, venueResults, venueSearching, venueError, venueManual,
      setVenueSearch: handleVenueSearchChange,
      onVenueManual: changeManual,
      onPickVenue: handlePickVenue,
      onClearVenue: clearVenue,
    },
  };
}
