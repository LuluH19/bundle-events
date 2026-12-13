"use client";

import { lazy, Suspense, useState, useEffect, useMemo, useCallback, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { captureEvent } from "@/src/lib/consent";
import type {
  BookedState,
  BookingKey,
  BundleSnapshot,
  DepartureSuggestion,
  FlightInfo,
  HotelMapItem,
  Location,
  PanelKind,
  RouteOption,
  Step,
  TrainJourney,
  TripPreference,
  TripSummary,
  Venue,
  VenuePickSource,
} from "@/src/types";
import { STEPS } from "@/src/types";
import { addDaysIso, dateOnly, formatDay, isSameDayTrip, localIsoDate, outboundSearch, returnSearch } from "@/src/utils/date";
import { eventArriveBy, eventTripDates, looksLikeAddress } from "@/src/utils/places";
import { runVenueSearch, VENUE_SEARCH_DEBOUNCE_MS, VENUE_SEARCH_MIN_CHARS } from "@/src/utils/venue-search";
import { followPreference, pickHotel, pickOption } from "@/src/utils/algorithms/recommend";
import { restoredHotelOptIn, stayNights, tripTotal } from "@/src/utils/trip";
import { venueProvider } from "@/src/utils/analytics";
import { reverseGeocode, searchLocation } from "@/src/services/geocoding";
import { getCurrentCoords, isGeolocationGranted } from "@/src/utils/geolocation";
import { useSession } from "@/src/hooks/useCurrentUser";
import type { HomeAddress } from "@/src/types";
import { cachedAddressSearch, cachedEventSearch, searchAddresses, searchEvents } from "@/src/services/events";
import { mergeVenueSuggestions } from "@/src/utils/venue-suggestions";
import { createBundle, updateBundle, fetchBundle } from "@/src/services/bundles";
import { HomeView } from "@/src/components/views/HomeView";
import type { Panel } from "@/src/components/trip/TripPanels";
import { loadingCopy } from "@/src/utils/loading";
import { parseVenueLink } from "@/src/utils/venue-link";
import { readTripCache, writeTripCache, type TripCache } from "@/src/utils/trip-cache";
import type { DateSelection } from "@/src/components/DateRangePicker";

const TripView = lazy(() => import("@/src/components/views/TripView").then((m) => ({ default: m.TripView })));
const BookView = lazy(() => import("@/src/components/views/BookView").then((m) => ({ default: m.BookView })));
const TripPanels = lazy(() => import("@/src/components/trip/TripPanels").then((m) => ({ default: m.TripPanels })));
const SaveBundleModal = lazy(() => import("@/src/components/SaveBundleModal").then((m) => ({ default: m.SaveBundleModal })));
const LoadingScreen = lazy(() => import("@/src/components/LoadingScreen").then((m) => ({ default: m.LoadingScreen })));

interface BundleBuilderProps {
  uuid?: string;
  step: Step;
  initialIdeas?: Venue[];
  header: ReactNode;
  footer: ReactNode;
  heroBackground?: ReactNode;
}

const capitalize = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export default function BundleBuilder({ uuid, step, initialIdeas, header, footer, heroBackground }: BundleBuilderProps) {
  const router = useRouter();
  const [cached] = useState(() => readTripCache(uuid));
  const snap = cached?.snapshot;
  const [hydrated, setHydrated] = useState(!uuid || !!cached);
  // The saved bundle could not be read: never autosave the empty state over it.
  const [loadFailed, setLoadFailed] = useState(false);
  const [departure, setDeparture] = useState<Location | null>(snap?.departure ?? null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState("");
  const departureTouchedRef = useRef(false);
  const departureFromGeoRef = useRef(false);
  const session = useSession();
  const homeAddress = session?.user?.home ?? null;
  const [venue, setVenue] = useState<Location | null>(snap?.venue ?? null);
  const [checkin, setCheckin] = useState(snap?.checkin ?? "");
  const [checkout, setCheckout] = useState(snap?.checkout ?? "");
  const [roundTrip, setRoundTrip] = useState(snap?.roundTrip ?? true);
  const [arriveBy, setArriveBy] = useState(snap?.arriveBy ?? "");
  const [leaveAfter, setLeaveAfter] = useState(snap?.leaveAfter ?? "");
  const [preference, setPreference] = useState<TripPreference | null>(snap && snap.preference !== undefined ? snap.preference : "fast");
  const [booked, setBooked] = useState<BookedState>(snap?.booked ?? {});

  const [depSearch, setDepSearch] = useState("");
  const [depResults, setDepResults] = useState<DepartureSuggestion[]>([]);
  const [venueSearch, setVenueSearch] = useState("");
  const [venueEvents, setVenueEvents] = useState<Venue[]>([]);
  const [venueAddresses, setVenueAddresses] = useState<Venue[]>([]);
  const [venueSearching, setVenueSearching] = useState(false);
  const [venueError, setVenueError] = useState("");
  const [venueManual, setVenueManual] = useState(false);
  const venueReqIdRef = useRef(0);

  const [outboundOptions, setOutboundOptions] = useState<RouteOption[]>(cached?.outboundOptions ?? []);
  const [returnOptions, setReturnOptions] = useState<RouteOption[]>(cached?.returnOptions ?? []);
  const [optionsLoading, setOptionsLoading] = useState(!!uuid && !cached?.optionsKey);
  const [selectedOutboundId, setSelectedOutboundId] = useState<string | null>(snap?.outboundOption?.id ?? null);
  const [selectedReturnId, setSelectedReturnId] = useState<string | null>(snap?.returnOption?.id ?? null);
  const [outboundTrains, setOutboundTrains] = useState<TrainJourney[]>(cached?.outboundTrains ?? []);
  const [returnTrains, setReturnTrains] = useState<TrainJourney[]>(cached?.returnTrains ?? []);
  const [outboundFlights, setOutboundFlights] = useState<FlightInfo[]>(cached?.outboundFlights ?? []);
  const [returnFlights, setReturnFlights] = useState<FlightInfo[]>(cached?.returnFlights ?? []);
  const [outPricesLoading, setOutPricesLoading] = useState(false);
  const [retPricesLoading, setRetPricesLoading] = useState(false);

  const [hotelRadius, setHotelRadius] = useState(10);
  const [hotelResults, setHotelResults] = useState<HotelMapItem[]>(cached?.hotelResults ?? []);
  const [hotelFetching, setHotelFetching] = useState(false);
  const [hotelError, setHotelError] = useState("");
  const [selectedHotel, setSelectedHotel] = useState<HotelMapItem | null>(snap?.selectedHotel ?? null);
  const [hotelOptIn, setHotelOptIn] = useState(() => (snap ? restoredHotelOptIn(snap) : false));

  const [panel, setPanel] = useState<Panel>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const openShare = useCallback(() => {
    captureEvent("bundle_share_opened", { step });
    setShareOpen(true);
  }, [step]);
  const [composing, setComposing] = useState(false);

  const optionsKeyRef = useRef(cached?.optionsKey ?? "");
  const hotelsKeyRef = useRef(cached?.hotelsKey ?? "");
  const outTimesKeyRef = useRef(cached?.outTimesKey ?? "");
  const retTimesKeyRef = useRef(cached?.retTimesKey ?? "");
  const outPricesKeyRef = useRef(cached?.outPricesKey ?? "");
  const retPricesKeyRef = useRef(cached?.retPricesKey ?? "");
  const venueMetaRef = useRef<{ city: string; provider: string } | null>(null);
  const stepRef = useRef(step);
  const preferenceRef = useRef(preference);
  useEffect(() => {
    preferenceRef.current = preference;
  }, [preference]);
  const tripPickRef = useRef({ outboundId: selectedOutboundId, returnId: selectedReturnId, booked });
  useEffect(() => {
    tripPickRef.current = { outboundId: selectedOutboundId, returnId: selectedReturnId, booked };
  }, [selectedOutboundId, selectedReturnId, booked]);
  const hotelRadiusRef = useRef(hotelRadius);
  useEffect(() => {
    hotelRadiusRef.current = hotelRadius;
  }, [hotelRadius]);
  useEffect(() => {
    stepRef.current = step;
  }, [step]);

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

  const dateLabel = useMemo(() => {
    if (!checkin) return "";
    if (!roundTrip || !checkout) return capitalize(formatDay(checkin));
    if (dayTrip) return `${capitalize(formatDay(checkin))}, aller-retour dans la journée`;
    return `${capitalize(formatDay(checkin))} → ${formatDay(sameDay ? stayCheckout : checkout)}`;
  }, [checkin, checkout, roundTrip, sameDay, dayTrip, stayCheckout]);

  const outbound = outboundOptions.find((o) => o.id === selectedOutboundId) || null;
  const ret = returnOptions.find((o) => o.id === selectedReturnId) || null;
  const hotelLoading = hotelFetching && !!venue && !!checkin;

  const buildSnapshot = useCallback(
    (): BundleSnapshot => ({
      departure,
      venue,
      checkin,
      checkout,
      roundTrip,
      outboundOption: outboundOptions.find((o) => o.id === selectedOutboundId) || null,
      returnOption: returnOptions.find((o) => o.id === selectedReturnId) || null,
      selectedHotel: withHotel ? selectedHotel : null,
      hotelOptIn: sameDay ? hotelOptIn : undefined,
      preference,
      arriveBy,
      leaveAfter,
      booked,
    }),
    [departure, venue, checkin, checkout, roundTrip, outboundOptions, selectedOutboundId, returnOptions, selectedReturnId, selectedHotel, hotelOptIn, sameDay, withHotel, preference, arriveBy, leaveAfter, booked]
  );

  useEffect(() => {
    if (!uuid || hydrated) return;
    let cancelled = false;
    fetchBundle(uuid)
      .then((record) => {
        if (cancelled) return;
        if (!record) {
          router.replace("/");
          return;
        }
        const d = record.data || ({} as BundleSnapshot);
        captureEvent("bundle_opened", { step: stepRef.current, round_trip: d.roundTrip ?? true });
        setDeparture(d.departure ?? null);
        setVenue(d.venue ?? null);
        setCheckin(d.checkin ?? "");
        setCheckout(d.checkout ?? "");
        setRoundTrip(d.roundTrip ?? true);
        setArriveBy(d.arriveBy ?? "");
        setLeaveAfter(d.leaveAfter ?? "");
        setPreference(d.preference === undefined ? "fast" : d.preference);
        setBooked(d.booked ?? {});
        const outOpt = d.outboundOption ?? null;
        const retOpt = d.returnOption ?? null;
        setOutboundOptions(outOpt ? [outOpt] : []);
        setReturnOptions(retOpt ? [retOpt] : []);
        setSelectedOutboundId(outOpt?.id ?? null);
        setSelectedReturnId(retOpt?.id ?? null);
        const optIn = restoredHotelOptIn({
          roundTrip: d.roundTrip ?? true,
          checkin: d.checkin ?? "",
          checkout: d.checkout ?? "",
          hotelOptIn: d.hotelOptIn,
          selectedHotel: d.selectedHotel ?? null,
        });
        const keepHotel = !isSameDayTrip(d.roundTrip ?? true, d.checkin ?? "", d.checkout ?? "") || optIn;
        setSelectedHotel(keepHotel ? (d.selectedHotel ?? null) : null);
        setHotelOptIn(optIn);
        setOptionsLoading(!!(d.departure && d.venue));
        setHotelFetching(!!(d.venue && d.checkin && keepHotel));
        setHydrated(true);
      })
      .catch(() => {
        if (!cancelled) {
          setOptionsLoading(false);
          setLoadFailed(true);
          setHydrated(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [uuid, hydrated, router]);

  useEffect(() => {
    if (!uuid || !hydrated || loadFailed) return;
    const snapshot = buildSnapshot();
    const t = setTimeout(() => {
      updateBundle(uuid, snapshot).catch(() => {});
    }, 600);
    return () => clearTimeout(t);
  }, [uuid, hydrated, loadFailed, buildSnapshot]);

  useEffect(() => {
    if (!depSearch.trim() || departure) return;
    const t = setTimeout(async () => {
      try {
        const r = await searchLocation(depSearch);
        setDepResults(r.map((x) => ({ displayName: x.displayName, address: x.address, coords: x.coords })));
      } catch {
        setDepResults([]);
      }
    }, 150);
    return () => clearTimeout(t);
  }, [depSearch, departure]);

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
      void runVenueSearch({
        query: trimmedVenueSearch,
        manual: venueManual,
        signal: controller.signal,
        isCurrent,
        deps: {
          cachedEventSearch,
          cachedAddressSearch,
          searchEvents,
          searchAddresses,
          mergeSuggestions: mergeVenueSuggestions,
          looksLikeAddress,
        },
        onUpdate: ({ events, addresses, searching, error }) => {
          setVenueEvents(events);
          setVenueAddresses(addresses);
          setVenueSearching(searching);
          setVenueError(error);
        },
      });
    }, VENUE_SEARCH_DEBOUNCE_MS);
    return () => {
      controller.abort();
      clearTimeout(t);
    };
  }, [trimmedVenueSearch, venueManual]);

  useEffect(() => {
    if (!departure || !venue) return;
    const key = `${departure.coords.lat},${departure.coords.lng}|${venue.coords.lat},${venue.coords.lng}`;
    if (optionsKeyRef.current === key) return;
    let cancelled = false;
    import("@/src/services/travel")
      .then(({ computeOptions }) =>
        Promise.all([
          computeOptions({ name: departure.name, coords: departure.coords }, { name: venue.name, coords: venue.coords }),
          computeOptions({ name: venue.name, coords: venue.coords }, { name: departure.name, coords: departure.coords }),
        ])
      )
      .then(([outOpts, retOpts]) => {
        if (cancelled) return;
        const pref = preferenceRef.current ?? "fast";
        optionsKeyRef.current = key;
        setOutboundOptions(outOpts);
        setReturnOptions(retOpts);
        setSelectedOutboundId((prev) => (prev && outOpts.some((o) => o.id === prev) ? prev : pickOption(outOpts, pref)?.id ?? null));
        setSelectedReturnId((prev) => (prev && retOpts.some((o) => o.id === prev) ? prev : pickOption(retOpts, pref)?.id ?? null));
      })
      .finally(() => !cancelled && setOptionsLoading(false));
    return () => {
      cancelled = true;
    };
  }, [departure, venue]);

  const onTripPages = step !== "home";

  useEffect(() => {
    if (!onTripPages || !departure || !venue || !outbound || !checkin) return;
    const key = `${outbound.id}|${checkin}|${arriveBy}`;
    if (outTimesKeyRef.current === key) return;
    let cancelled = false;
    const search = outboundSearch(checkin, arriveBy || undefined, new Date());
    const needTrain = outbound.route.segments.some((s) => s.mode === "train") && search;
    const needPlane = outbound.mode === "plane";
    if (!needTrain && !needPlane) return;
    import("@/src/services/travel")
      .then(({ fetchTrainInfo, fetchFlightInfo }) => {
        const jobs: Promise<unknown>[] = [];
        if (needTrain && search) {
          jobs.push(fetchTrainInfo(departure.coords, venue.coords, search.iso, search.represents).then((j) => !cancelled && setOutboundTrains(j)));
        }
        if (needPlane) {
          jobs.push(fetchFlightInfo(departure.coords, venue.coords, checkin).then((f) => !cancelled && setOutboundFlights(f)));
        }
        return Promise.all(jobs);
      })
      .then(() => {
        if (!cancelled) outTimesKeyRef.current = key;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [onTripPages, departure, venue, outbound, checkin, arriveBy]);

  useEffect(() => {
    if (!onTripPages || !departure || !venue || !ret || !returnDate) return;
    const key = `${ret.id}|${returnDate}|${leaveAfter}|${dayTrip ? arriveBy : ""}`;
    if (retTimesKeyRef.current === key) return;
    let cancelled = false;
    const search = returnSearch(returnDate, leaveAfter || undefined, new Date(), dayTrip ? arriveBy || undefined : undefined, dayTrip);
    const needTrain = ret.route.segments.some((s) => s.mode === "train") && search;
    const needPlane = ret.mode === "plane";
    if (!needTrain && !needPlane) return;
    import("@/src/services/travel")
      .then(({ fetchTrainInfo, fetchFlightInfo }) => {
        const jobs: Promise<unknown>[] = [];
        if (needTrain && search) {
          jobs.push(fetchTrainInfo(venue.coords, departure.coords, search.iso, search.represents).then((j) => !cancelled && setReturnTrains(j)));
        }
        if (needPlane) {
          jobs.push(fetchFlightInfo(venue.coords, departure.coords, returnDate).then((f) => !cancelled && setReturnFlights(f)));
        }
        return Promise.all(jobs);
      })
      .then(() => {
        if (!cancelled) retTimesKeyRef.current = key;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [onTripPages, departure, venue, ret, returnDate, leaveAfter, arriveBy, dayTrip]);

  useEffect(() => {
    if (!onTripPages || !outboundOptions.length || !checkin) return;
    const search = outboundSearch(checkin, arriveBy || undefined, new Date());
    if (!search) return;
    const key = `${optionsKeyRef.current}|${search.iso}|${search.represents}`;
    if (outPricesKeyRef.current === key && outboundOptions.every((o) => o.quote)) return;
    let cancelled = false;
    setOutPricesLoading(true);
    import("@/src/services/prices")
      .then(({ quoteOptions }) => quoteOptions(outboundOptions, search))
      .then((quoted) => {
        if (cancelled) return;
        outPricesKeyRef.current = key;
        setOutboundOptions(quoted);
        const pref = preferenceRef.current;
        const pick = tripPickRef.current;
        const next = pref && !pick.booked.outbound ? followPreference(quoted, pick.outboundId, pref) : null;
        if (next && next !== pick.outboundId) {
          setSelectedOutboundId(next);
          setOutboundTrains([]);
          setOutboundFlights([]);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setOutPricesLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- quote once per optionsKey + search window; options identity updates after quote
  }, [onTripPages, checkin, arriveBy, outboundOptions.length, optionsLoading]);

  useEffect(() => {
    if (!onTripPages || !roundTrip || !returnOptions.length || !returnDate) return;
    const search = returnSearch(returnDate, leaveAfter || undefined, new Date(), dayTrip ? arriveBy || undefined : undefined, dayTrip);
    if (!search) return;
    const key = `${optionsKeyRef.current}|${search.iso}|${search.represents}`;
    if (retPricesKeyRef.current === key && returnOptions.every((o) => o.quote)) return;
    let cancelled = false;
    setRetPricesLoading(true);
    import("@/src/services/prices")
      .then(({ quoteOptions }) => quoteOptions(returnOptions, search))
      .then((quoted) => {
        if (cancelled) return;
        retPricesKeyRef.current = key;
        setReturnOptions(quoted);
        const pref = preferenceRef.current;
        const pick = tripPickRef.current;
        const next = pref && !pick.booked.return ? followPreference(quoted, pick.returnId, pref) : null;
        if (next && next !== pick.returnId) {
          setSelectedReturnId(next);
          setReturnTrains([]);
          setReturnFlights([]);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setRetPricesLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- quote once per optionsKey + search window; options identity updates after quote
  }, [onTripPages, roundTrip, returnDate, leaveAfter, arriveBy, dayTrip, returnOptions.length, optionsLoading]);

  useEffect(() => {
    if (!venue || !checkin || !stayCheckout || !withHotel) return;
    const key = `${venue.coords.lat},${venue.coords.lng}|${dateOnly(checkin)}|${dateOnly(stayCheckout)}`;
    if (hotelsKeyRef.current === key) return;
    let cancelled = false;
    const params = new URLSearchParams({
      lat: String(venue.coords.lat),
      lng: String(venue.coords.lng),
      radius: "50",
      checkin: dateOnly(checkin),
      checkout: dateOnly(stayCheckout),
    });
    const t = setTimeout(() => {
      setHotelFetching(true);
      fetch(`/api/hotels/search?${params}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status))))
        .then((data: HotelMapItem[]) => {
          if (cancelled) return;
          const list = Array.isArray(data) ? data : [];
          if (list.length) hotelsKeyRef.current = key;
          setHotelResults(list);
          setHotelError(list.length ? "" : "Aucun hôtel trouvé autour de la salle.");
          setSelectedHotel((prev) => prev ?? pickHotel(list, venue.coords, preferenceRef.current ?? "fast", hotelRadiusRef.current));
        })
        .catch(() => {
          if (!cancelled) {
            setHotelResults([]);
            setHotelError("La recherche d'hôtels a échoué. Réessaie dans un instant.");
          }
        })
        .finally(() => !cancelled && setHotelFetching(false));
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(t);
      // The pending request is dropped (e.g. hotel unchecked): never leave the spinner on.
      setHotelFetching(false);
    };
  }, [venue, checkin, stayCheckout, withHotel]);

  const clearQuotes = (opts: RouteOption[]) =>
    opts.map((o) => {
      const next = { ...o };
      delete next.quote;
      delete next.modeQuotes;
      return next;
    });

  const resetRoutes = () => {
    optionsKeyRef.current = "";
    outTimesKeyRef.current = "";
    retTimesKeyRef.current = "";
    outPricesKeyRef.current = "";
    retPricesKeyRef.current = "";
    setOutboundOptions([]);
    setReturnOptions([]);
    setSelectedOutboundId(null);
    setSelectedReturnId(null);
    setOutboundTrains([]);
    setReturnTrains([]);
    setOutboundFlights([]);
    setReturnFlights([]);
    setOutPricesLoading(false);
    setRetPricesLoading(false);
    setBooked({});
  };

  const handleDepSearchChange = (val: string) => {
    departureTouchedRef.current = true;
    setGeoError("");
    setDepSearch(val);
    if (val.length < 3) setDepResults([]);
    if (departure) {
      setDeparture(null);
      resetRoutes();
    }
  };

  const handleUseMyPosition = async (source: "button" | "auto" = "button") => {
    if (source === "button") departureTouchedRef.current = true;
    setLocating(true);
    setGeoError("");
    try {
      const coords = await getCurrentCoords();
      const label = await reverseGeocode(coords);
      if (source === "auto" && departureTouchedRef.current) return;
      departureFromGeoRef.current = source === "auto";
      captureEvent("departure_selected", { source: source === "auto" ? "geolocation_auto" : "geolocation" });
      setDeparture({ id: `dep-${Date.now()}`, name: label.split(",")[0], coords, type: "departure", address: label });
      setDepSearch(label);
      setDepResults([]);
      resetRoutes();
      if (venue) setOptionsLoading(true);
    } catch {
      if (source === "button") setGeoError("Position indisponible : autorise la localisation dans ton navigateur, ou tape ton adresse.");
    } finally {
      setLocating(false);
    }
  };

  const locateRef = useRef(handleUseMyPosition);
  useEffect(() => {
    locateRef.current = handleUseMyPosition;
  });

  const autoLocateRef = useRef(false);
  useEffect(() => {
    if (step !== "home" || departure || autoLocateRef.current) return;
    autoLocateRef.current = true;
    isGeolocationGranted().then((granted) => {
      if (granted && !departureTouchedRef.current) void locateRef.current("auto");
    });
  }, [step, departure]);

  const handlePickDeparture = (r: DepartureSuggestion, source: "search" | "home_address" | "home_address_auto" = "search") => {
    departureTouchedRef.current = true;
    departureFromGeoRef.current = false;
    captureEvent("departure_selected", { source });
    setDeparture({ id: `dep-${Date.now()}`, name: r.displayName.split(",")[0], coords: r.coords, type: "departure", address: r.address });
    setDepSearch(r.displayName);
    setDepResults([]);
    resetRoutes();
    if (venue) setOptionsLoading(true);
  };

  const homeSuggestion = (home: HomeAddress): DepartureSuggestion => ({ displayName: home.label, address: home.address, coords: home.coords });

  const handleUseHome = () => {
    if (homeAddress) handlePickDeparture(homeSuggestion(homeAddress), "home_address");
  };

  const pickHomeRef = useRef(handlePickDeparture);
  useEffect(() => {
    pickHomeRef.current = handlePickDeparture;
  });

  useEffect(() => {
    if (step !== "home" || !homeAddress || departureTouchedRef.current) return;
    if (departure && !departureFromGeoRef.current) return;
    pickHomeRef.current(homeSuggestion(homeAddress), "home_address_auto");
  }, [step, homeAddress, departure]);

  const handleClearDeparture = () => {
    departureTouchedRef.current = true;
    setDeparture(null);
    setDepSearch("");
    resetRoutes();
  };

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

  const handleVenueManual = (manual: boolean) => {
    venueReqIdRef.current += 1;
    setVenueManual(manual);
    setVenueSearch("");
    setVenueEvents([]);
    setVenueAddresses([]);
    setVenueSearching(false);
    setVenueError("");
  };

  const handlePickVenue = (v: Venue, source: VenuePickSource) => {
    const provider = venueProvider(v.id);
    venueMetaRef.current = { city: v.city, provider };
    venueReqIdRef.current += 1;
    captureEvent("venue_selected", { source, venue_provider: provider, city: v.city, has_date: Boolean(v.dateLabel) });
    setVenue({ id: v.id, name: v.name, coords: v.coords, type: "venue", address: v.address, startDate: v.startDate, endDate: v.endDate });
    const now = new Date();
    const eventDates = eventTripDates(v.startDate, v.endDate, localIsoDate(now));
    if (eventDates) {
      setRoundTrip(true);
      handleDates({ ...eventDates, arriveBy: eventArriveBy(v.startDate, v.startTime, eventDates.checkin, now), leaveAfter: "" }, false);
    }
    setVenueSearch("");
    setVenueSearching(false);
    setVenueError("");
    setVenueEvents([]);
    setVenueAddresses([]);
    setSelectedHotel(null);
    resetRoutes();
    setHotelResults([]);
    setHotelError("");
    hotelsKeyRef.current = "";
    setHotelFetching(withHotel);
    if (departure) setOptionsLoading(true);
  };

  useEffect(() => {
    if (step !== "home" || uuid) return;
    const linked = parseVenueLink(window.location.search);
    if (!linked) return;
    window.history.replaceState(null, "", "/");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    handlePickVenue(linked, "events_page");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleClearVenue = () => {
    venueMetaRef.current = null;
    venueReqIdRef.current += 1;
    setVenue(null);
    setVenueManual(false);
    setVenueSearch("");
    setVenueSearching(false);
    setVenueError("");
    setVenueEvents([]);
    setVenueAddresses([]);
    setSelectedHotel(null);
    resetRoutes();
    setHotelResults([]);
    setHotelError("");
  };

  const handleRoundTrip = (v: boolean) => {
    setRoundTrip(v);
    if (!v) {
      setCheckout("");
      setLeaveAfter("");
    }
    setBooked({});
  };

  function handleDates(d: DateSelection, track = true) {
    const changed = d.checkin !== dateOnly(checkin) || d.checkout !== dateOnly(checkout);
    const timesChanged =
      changed || d.arriveBy !== arriveBy || d.leaveAfter !== leaveAfter;
    if (changed && track) {
      const oneDay = isSameDayTrip(roundTrip, d.checkin, d.checkout);
      captureEvent("dates_selected", {
        round_trip: roundTrip,
        same_day: oneDay,
        nights: roundTrip && d.checkout && !oneDay ? stayNights(d.checkin, d.checkout) : 0,
        has_arrive_by: Boolean(d.arriveBy),
        has_leave_after: Boolean(d.leaveAfter),
      });
    }
    setCheckin(d.checkin);
    setCheckout(d.checkout);
    setArriveBy(d.arriveBy);
    setLeaveAfter(d.leaveAfter);
    setOutboundTrains([]);
    setReturnTrains([]);
    if (timesChanged) {
      outTimesKeyRef.current = "";
      retTimesKeyRef.current = "";
      outPricesKeyRef.current = "";
      retPricesKeyRef.current = "";
      setOutboundOptions((prev) => clearQuotes(prev));
      setReturnOptions((prev) => clearQuotes(prev));
    }
    if (changed) {
      const nextSameDay = isSameDayTrip(true, d.checkin, d.checkout);
      setSelectedHotel(null);
      setHotelResults([]);
      setHotelError("");
      setBooked({});
      hotelsKeyRef.current = "";
      if (nextSameDay) setHotelOptIn(false);
    }
  }


  const unbook = (keys: BookingKey[]) =>
    setBooked((b) => {
      const next = { ...b };
      keys.forEach((k) => delete next[k]);
      return next;
    });

  const handlePreference = (p: TripPreference) => {
    captureEvent("preference_selected", { preference: p });
    setPreference(p);
    const out = pickOption(outboundOptions, p);
    const back = pickOption(returnOptions, p);
    const hotel = withHotel ? pickHotel(hotelResults, venue?.coords ?? null, p, hotelRadius) : null;
    const changed: BookingKey[] = [];
    if (out && out.id !== selectedOutboundId) {
      setSelectedOutboundId(out.id);
      setOutboundTrains([]);
      setOutboundFlights([]);
      changed.push("outbound");
    }
    if (back && back.id !== selectedReturnId) {
      setSelectedReturnId(back.id);
      setReturnTrains([]);
      setReturnFlights([]);
      changed.push("return");
    }
    if (hotel && hotel.id !== selectedHotel?.id) {
      setSelectedHotel(hotel);
      changed.push("hotel");
    }
    unbook(changed);
  };

  const handleSelectOutbound = (id: string) => {
    if (id === selectedOutboundId) return;
    captureEvent("travel_option_selected", { direction: "outbound", transport_mode: outboundOptions.find((o) => o.id === id)?.mode });
    setSelectedOutboundId(id);
    setOutboundTrains([]);
    setOutboundFlights([]);
    setPreference(null);
    unbook(["outbound"]);
  };

  const handleSelectReturn = (id: string) => {
    if (id === selectedReturnId) return;
    captureEvent("travel_option_selected", { direction: "return", transport_mode: returnOptions.find((o) => o.id === id)?.mode });
    setSelectedReturnId(id);
    setReturnTrains([]);
    setReturnFlights([]);
    setPreference(null);
    unbook(["return"]);
  };

  const handleChooseHotel = (h: HotelMapItem) => {
    captureEvent("hotel_selected", { has_price: Boolean(h.pricePerNight), has_rating: Boolean(h.stars || h.rating) });
    setHotelOptIn(true);
    setSelectedHotel(h);
    setPreference(null);
    unbook(["hotel"]);
  };

  const handleAddHotel = () => {
    captureEvent("hotel_opt_in", { enabled: true });
    setHotelOptIn(true);
    if (selectedHotel) return;
    const next = venue && hotelResults.length ? pickHotel(hotelResults, venue.coords, preferenceRef.current ?? "fast", hotelRadius) : null;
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
    unbook(["hotel"]);
  };

  const handleToggleBooked = (key: BookingKey) => {
    // Lu hors du setBooked : booking_marked ne part qu'une fois, même en StrictMode.
    const value = !booked[key];
    captureEvent("booking_marked", { item: key, booked: value });
    setBooked((b) => ({ ...b, [key]: value }));
  };

  const pathFor = useCallback(
    (s: Step, id = uuid) => {
      const segment = STEPS.find((x) => x.id === s)?.segment ?? "";
      if (!id) return "/";
      return segment ? `/${id}/${segment}` : `/${id}`;
    },
    [uuid]
  );

  const liveTripRef = useRef<{ buildSnapshot: () => BundleSnapshot; cache: Omit<TripCache, "uuid" | "snapshot"> } | null>(null);
  useEffect(() => {
    liveTripRef.current = {
      buildSnapshot,
      cache: {
        outboundOptions,
        returnOptions,
        optionsKey: optionsKeyRef.current,
        hotelResults,
        hotelsKey: hotelsKeyRef.current,
        outboundTrains,
        returnTrains,
        outboundFlights,
        returnFlights,
        outTimesKey: outTimesKeyRef.current,
        retTimesKey: retTimesKeyRef.current,
        outPricesKey: outPricesKeyRef.current,
        retPricesKey: retPricesKeyRef.current,
      },
    };
  });

  const rememberTrip = useCallback((id: string): BundleSnapshot | null => {
    const live = liveTripRef.current;
    if (!live) return null;
    const snapshot = live.buildSnapshot();
    writeTripCache({ uuid: id, snapshot, ...live.cache });
    return snapshot;
  }, []);

  const go = useCallback(
    (s: Step) => {
      if (s !== "home" && !uuid) return;
      if (s === "book" && stepRef.current === "trip") captureEvent("book_step_opened", { round_trip: roundTrip, with_hotel: withHotel && !!selectedHotel });
      if (uuid && hydrated && !loadFailed) {
        const snapshot = rememberTrip(uuid);
        if (snapshot) updateBundle(uuid, snapshot).catch(() => {});
      }
      router.push(pathFor(s));
    },
    [uuid, hydrated, loadFailed, rememberTrip, router, pathFor, roundTrip, withHotel, selectedHotel]
  );

  const canCompose = !!(departure && venue && checkin && (!roundTrip || checkout));
  const total = tripTotal({ outbound, ret, hotel: selectedHotel, nights, roundTrip, withHotel });

  const handleCompose = useCallback(async () => {
    if (!canCompose) return;
    if (uuid) {
      go("trip");
      return;
    }
    setComposing(true);
    try {
      const snapshot = buildSnapshot();
      const id = await createBundle(snapshot);
      captureEvent("bundle_composed", {
        round_trip: roundTrip,
        same_day: sameDay,
        hotel_nights: withHotel ? nights : 0,
        city: venueMetaRef.current?.city ?? null,
        venue_provider: venueMetaRef.current?.provider ?? null,
        outbound_mode: outbound?.mode ?? null,
        return_mode: roundTrip ? ret?.mode ?? null : null,
        preference,
        estimated_total_eur: total.total > 0 ? Math.round(total.total) : null,
      });
      rememberTrip(id);
      router.push(pathFor("trip", id));
    } catch {
      setComposing(false);
    }
  }, [canCompose, uuid, go, buildSnapshot, rememberTrip, roundTrip, sameDay, withHotel, nights, outbound, ret, preference, total.total, router, pathFor]);

  const pricesLoading = outPricesLoading || retPricesLoading;

  const trip: TripSummary = {
    departure,
    venue,
    dateLabel,
    checkin,
    stayCheckout,
    returnDate,
    roundTrip,
    sameDay,
    withHotel,
    nights,
    outbound,
    ret,
    hotel: withHotel ? selectedHotel : null,
    preference,
    total,
    outboundTrains,
    returnTrains,
    outboundFlights,
    returnFlights,
    optionsLoading,
    pricesLoading,
    hotelLoading,
    hotelError,
    arriveBy,
    leaveAfter,
  };

  const openPanel = (p: PanelKind) => setPanel(p);

  if (uuid && !hydrated) {
    return (
      <Suspense fallback={null}>
        <LoadingScreen />
      </Suspense>
    );
  }

  const missingSearch = step !== "home" && (!departure || !venue);

  return (
    <div className="flex min-h-dvh flex-col">
      {header}

      <main className="flex-1">
        {step === "home" && (
          <HomeView
            departure={departure}
            venue={venue}
            depSearch={depSearch}
            setDepSearch={handleDepSearchChange}
            depResults={depResults}
            onPickDeparture={handlePickDeparture}
            onClearDeparture={handleClearDeparture}
            onUseMyPosition={() => void handleUseMyPosition("button")}
            homeAddress={homeAddress}
            onUseHome={handleUseHome}
            locating={locating}
            geoError={geoError}
            venueSearch={venueSearch}
            setVenueSearch={handleVenueSearchChange}
            venueResults={venueManual ? venueAddresses : mergeVenueSuggestions(venueEvents, venueAddresses, venueSearch)}
            venueSearching={venueSearching}
            venueError={venueError}
            venueManual={venueManual}
            onVenueManual={handleVenueManual}
            onPickVenue={handlePickVenue}
            onClearVenue={handleClearVenue}
            dateLabel={dateLabel}
            onOpenDates={() => openPanel("dates")}
            canCompose={canCompose}
            composing={composing}
            onCompose={handleCompose}
            initialIdeas={initialIdeas}
            heroBackground={heroBackground}
          />
        )}

        {missingSearch && (
          <div className="mx-auto max-w-md px-6 py-24 text-center">
            <h1 className="font-display text-[28px] font-extrabold text-ink">Il manque ta recherche</h1>
            <p className="mt-2 text-slate-500">Indique ton départ et ton événement pour voir ton voyage.</p>
            <button
              type="button"
              onClick={() => go("home")}
              className="mt-6 rounded-xl bg-billet px-6 py-3 text-[15px] font-bold text-white hover:bg-billet-600"
            >
              Commencer une recherche
            </button>
          </div>
        )}

        {step === "trip" && !missingSearch && optionsLoading && !outbound && (
          <Suspense fallback={null}>
            <LoadingScreen embedded {...loadingCopy(roundTrip, withHotel)} />
          </Suspense>
        )}

        {step === "trip" && !missingSearch && !(optionsLoading && !outbound) && (
          <Suspense fallback={null}>
            <TripView
              trip={trip}
              onGo={go}
              onOpenPanel={openPanel}
              onPreference={handlePreference}
              onAddHotel={handleAddHotel}
              onRemoveHotel={handleRemoveHotel}
              onShare={uuid ? openShare : undefined}
            />
          </Suspense>
        )}

        {step === "book" && !missingSearch && (
          <Suspense fallback={null}>
            <BookView
              bundleId={uuid ?? null}
              trip={trip}
              booked={booked}
              onToggleBooked={handleToggleBooked}
              onGo={go}
              onOpenPanel={openPanel}
              onShare={openShare}
              onAddHotel={handleAddHotel}
              onRemoveHotel={handleRemoveHotel}
            />
          </Suspense>
        )}
      </main>

      {footer}

      {panel !== null && (
        <Suspense fallback={null}>
          <TripPanels
            panel={panel}
            onClose={() => setPanel(null)}
            roundTrip={roundTrip}
            onRoundTrip={step === "home" ? handleRoundTrip : undefined}
            dates={{ checkin, checkout, arriveBy, leaveAfter }}
            stayCheckout={stayCheckout}
            onDates={handleDates}
            outboundOptions={outboundOptions}
            returnOptions={returnOptions}
            selectedOutboundId={selectedOutboundId}
            selectedReturnId={selectedReturnId}
            optionsLoading={optionsLoading}
            pricesLoading={pricesLoading}
            onSelectOutbound={handleSelectOutbound}
            onSelectReturn={handleSelectReturn}
            hotels={hotelResults}
            venue={venue}
            selectedHotel={selectedHotel}
            preference={preference ?? "fast"}
            hotelRadius={hotelRadius}
            onHotelRadius={setHotelRadius}
            hotelLoading={hotelLoading}
            hotelError={hotelError}
            onChooseHotel={handleChooseHotel}
          />
        </Suspense>
      )}

      {shareOpen && uuid && (
        <Suspense fallback={null}>
          <SaveBundleModal bundleId={uuid} step={step === "trip" ? "trip" : "book"} onClose={() => setShareOpen(false)} />
        </Suspense>
      )}

      {composing && (
        <Suspense fallback={null}>
          <LoadingScreen overlay {...loadingCopy(roundTrip, withHotel)} />
        </Suspense>
      )}
    </div>
  );
}
