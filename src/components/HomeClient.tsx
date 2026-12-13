"use client";

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type {
  BundleSnapshot,
  DepartureSuggestion,
  HomeAddress,
  HotelMapItem,
  Location,
  RouteOption,
  Venue,
  VenuePickSource,
} from "@/src/types";
import { addDaysIso, dateOnly, eventDays, formatDay, isSameDayTrip, localIsoDate } from "@/src/utils/date";
import { eventTripDates } from "@/src/utils/places";
import {
  runVenueSearch,
  VENUE_SEARCH_DEBOUNCE_MS,
  VENUE_SEARCH_MIN_CHARS,
  venueEmptyMessage,
  venueErrorMessage,
  type VenueSearchDeps,
} from "@/src/utils/venue-search";
import { venueProvider } from "@/src/utils/analytics";
import { loadingCopy } from "@/src/utils/loading";
import { captureEvent } from "@/src/lib/consent";
import { instrumentVenueSearch } from "@/src/utils/venue-search-analytics";
import { useCurrentUser, useSession } from "@/src/hooks/useCurrentUser";
import { CityIdeas, SearchField } from "@/src/components/views/HomeView";
import { IconCalendar, IconPin, IconSearch, IconTicket } from "@/src/components/ui";
import type { DateSelection } from "@/src/components/DateRangePicker";

const DateRangePicker = lazy(() => import("@/src/components/DateRangePicker").then((m) => ({ default: m.DateRangePicker })));
const MyBundles = lazy(() => import("@/src/components/MyBundles").then((m) => ({ default: m.MyBundles })));
const LoadingScreen = lazy(() => import("@/src/components/LoadingScreen").then((m) => ({ default: m.LoadingScreen })));

const capitalize = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const MY_POSITION = "my-position";
const HOME = "home";

interface HomeClientProps {
  initialIdeas?: Venue[];
  heroBackground: ReactNode;
  heroHeading: ReactNode;
  reasons: ReactNode;
}

export function HomeClient({ initialIdeas, heroBackground, heroHeading, reasons }: HomeClientProps) {
  const router = useRouter();
  const session = useSession();
  const user = useCurrentUser();
  const homeAddress = session?.user?.home ?? null;

  const [departure, setDeparture] = useState<Location | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState("");
  const departureTouchedRef = useRef(false);
  const departureFromGeoRef = useRef(false);

  const [venue, setVenue] = useState<Location | null>(null);
  const [checkin, setCheckin] = useState("");
  const [checkout, setCheckout] = useState("");
  const [roundTrip, setRoundTrip] = useState(true);
  const [arriveBy, setArriveBy] = useState("");
  const [leaveAfter, setLeaveAfter] = useState("");

  const [depSearch, setDepSearch] = useState("");
  const [depResults, setDepResults] = useState<DepartureSuggestion[]>([]);
  const [venueSearch, setVenueSearch] = useState("");
  const [venueResults, setVenueResults] = useState<Venue[]>([]);
  const [venueSearching, setVenueSearching] = useState(false);
  const [venueError, setVenueError] = useState("");
  const [venueManual, setVenueManual] = useState(false);
  const venueReqIdRef = useRef(0);
  const venueDepsRef = useRef<VenueSearchDeps | null>(null);

  const [datesOpen, setDatesOpen] = useState(false);
  const [composing, setComposing] = useState(false);

  const outboundOptionsRef = useRef<RouteOption[]>([]);
  const returnOptionsRef = useRef<RouteOption[]>([]);
  const selectedOutboundRef = useRef<RouteOption | null>(null);
  const selectedReturnRef = useRef<RouteOption | null>(null);
  const hotelResultsRef = useRef<HotelMapItem[]>([]);
  const selectedHotelRef = useRef<HotelMapItem | null>(null);
  const optionsKeyRef = useRef("");
  const hotelsKeyRef = useRef("");
  const venueMetaRef = useRef<{ city: string; provider: string } | null>(null);

  const sameDay = isSameDayTrip(roundTrip, checkin, checkout);
  const withHotel = !sameDay;
  const stayCheckout = useMemo(() => {
    if (!checkin) return "";
    if (roundTrip && checkout && !sameDay) return dateOnly(checkout);
    return addDaysIso(checkin, 1);
  }, [checkin, checkout, roundTrip, sameDay]);

  const dateLabel = useMemo(() => {
    if (!checkin) return "";
    if (!roundTrip || !checkout) return capitalize(formatDay(checkin));
    if (sameDay) return `${capitalize(formatDay(checkin))}, aller-retour dans la journée`;
    return `${capitalize(formatDay(checkin))} → ${formatDay(checkout)}`;
  }, [checkin, checkout, roundTrip, sameDay]);

  const resetPrewarm = () => {
    optionsKeyRef.current = "";
    outboundOptionsRef.current = [];
    returnOptionsRef.current = [];
    selectedOutboundRef.current = null;
    selectedReturnRef.current = null;
  };

  useEffect(() => {
    if (!depSearch.trim() || departure) return;
    const t = setTimeout(async () => {
      try {
        const { searchLocation } = await import("@/src/services/geocoding");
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
    const loaded = venueDepsRef.current;
    if (loaded) {
      const needEvents = !venueManual && loaded.cachedEventSearch(trimmedVenueSearch) === undefined;
      const needAddresses = loaded.cachedAddressSearch(trimmedVenueSearch) === undefined;
      if (!needEvents && !needAddresses) return;
    }
    const reqId = ++venueReqIdRef.current;
    const controller = new AbortController();
    const isCurrent = () => !controller.signal.aborted && venueReqIdRef.current === reqId;
    const t = setTimeout(async () => {
      try {
        let deps = venueDepsRef.current;
        if (!deps) {
          const [{ cachedAddressSearch, cachedEventSearch, searchAddresses, searchEvents }, { mergeVenueSuggestions }] = await Promise.all([
            import("@/src/services/events"),
            import("@/src/utils/venue-suggestions"),
          ]);
          deps = {
            cachedEventSearch,
            cachedAddressSearch,
            searchEvents,
            searchAddresses,
            mergeSuggestions: mergeVenueSuggestions,
          };
          venueDepsRef.current = deps;
        }
        if (!isCurrent()) return;
        const tracked = instrumentVenueSearch(deps, {
          query: trimmedVenueSearch,
          manual: venueManual,
          signal: controller.signal,
          capture: captureEvent,
        });
        const search = runVenueSearch({
          query: trimmedVenueSearch,
          manual: venueManual,
          signal: controller.signal,
          isCurrent,
          deps: tracked.deps,
          onUpdate: ({ results, searching, error }) => {
            setVenueResults(results);
            setVenueSearching(searching);
            setVenueError(error);
          },
        });
        tracked.report();
        await search;
      } catch {
        if (!isCurrent()) return;
        setVenueResults([]);
        setVenueSearching(false);
        setVenueError(venueErrorMessage(venueManual));
      }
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
    Promise.all([import("@/src/services/travel"), import("@/src/utils/algorithms/recommend")])
      .then(([{ computeOptions }, { pickOption }]) =>
        Promise.all([
          computeOptions({ name: departure.name, coords: departure.coords }, { name: venue.name, coords: venue.coords }),
          computeOptions({ name: venue.name, coords: venue.coords }, { name: departure.name, coords: departure.coords }),
        ]).then(([outOpts, retOpts]) => {
          if (cancelled) return;
          optionsKeyRef.current = key;
          outboundOptionsRef.current = outOpts;
          returnOptionsRef.current = retOpts;
          selectedOutboundRef.current = pickOption(outOpts, "fast");
          selectedReturnRef.current = pickOption(retOpts, "fast");
        }),
      )
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [departure, venue]);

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
      Promise.all([
        fetch(`/api/hotels/search?${params}`).then((r) => (r.ok ? r.json() : [])),
        import("@/src/utils/algorithms/recommend"),
      ])
        .then(([data, { pickHotel }]) => {
          if (cancelled) return;
          const list = Array.isArray(data) ? (data as HotelMapItem[]) : [];
          if (list.length) hotelsKeyRef.current = key;
          hotelResultsRef.current = list;
          selectedHotelRef.current = pickHotel(list, venue.coords, "fast");
        })
        .catch(() => {});
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [venue, checkin, stayCheckout, withHotel]);

  const handleUseMyPosition = async (source: "button" | "auto" = "button") => {
    if (source === "button") departureTouchedRef.current = true;
    setLocating(true);
    setGeoError("");
    try {
      const [{ getCurrentCoords }, { reverseGeocode }] = await Promise.all([
        import("@/src/utils/geolocation"),
        import("@/src/services/geocoding"),
      ]);
      const coords = await getCurrentCoords();
      const label = await reverseGeocode(coords);
      if (source === "auto" && departureTouchedRef.current) return;
      departureFromGeoRef.current = source === "auto";
      captureEvent("departure_selected", { source: source === "auto" ? "geolocation_auto" : "geolocation" });
      setDeparture({ id: `dep-${Date.now()}`, name: label.split(",")[0], coords, type: "departure", address: label });
      setDepSearch(label);
      setDepResults([]);
      resetPrewarm();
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
    if (departure || autoLocateRef.current) return;
    autoLocateRef.current = true;
    if (typeof navigator === "undefined" || !navigator.permissions) return;
    navigator.permissions
      .query({ name: "geolocation" })
      .then((s) => {
        if (s.state === "granted" && !departureTouchedRef.current) void locateRef.current("auto");
      })
      .catch(() => {});
  }, [departure]);

  const handlePickDeparture = (r: DepartureSuggestion, source: "search" | "home_address" | "home_address_auto" = "search") => {
    departureTouchedRef.current = true;
    departureFromGeoRef.current = false;
    captureEvent("departure_selected", { source });
    setDeparture({ id: `dep-${Date.now()}`, name: r.displayName.split(",")[0], coords: r.coords, type: "departure", address: r.address });
    setDepSearch(r.displayName);
    setDepResults([]);
    resetPrewarm();
  };

  const homeSuggestion = (home: HomeAddress): DepartureSuggestion => ({ displayName: home.label, address: home.address, coords: home.coords });

  const pickHomeRef = useRef(handlePickDeparture);
  useEffect(() => {
    pickHomeRef.current = handlePickDeparture;
  });

  useEffect(() => {
    if (!homeAddress || departureTouchedRef.current) return;
    if (departure && !departureFromGeoRef.current) return;
    pickHomeRef.current(homeSuggestion(homeAddress), "home_address_auto");
  }, [homeAddress, departure]);

  const handleDates = (d: DateSelection, track = true) => {
    const changed = d.checkin !== dateOnly(checkin) || d.checkout !== dateOnly(checkout);
    if (changed && track) {
      const oneDay = isSameDayTrip(roundTrip, d.checkin, d.checkout);
      const nightsCount =
        roundTrip && d.checkout && !oneDay
          ? Math.max(1, Math.round((Date.parse(`${d.checkout.slice(0, 10)}T00:00:00Z`) - Date.parse(`${d.checkin.slice(0, 10)}T00:00:00Z`)) / 86400000))
          : 0;
      captureEvent("dates_selected", {
        round_trip: roundTrip,
        same_day: oneDay,
        nights: nightsCount,
        has_arrive_by: Boolean(d.arriveBy),
        has_leave_after: Boolean(d.leaveAfter),
      });
    }
    setCheckin(d.checkin);
    setCheckout(d.checkout);
    setArriveBy(d.arriveBy);
    setLeaveAfter(d.leaveAfter);
    if (changed) {
      selectedHotelRef.current = null;
      hotelResultsRef.current = [];
      hotelsKeyRef.current = "";
    }
  };

  const handleVenueManual = (manual: boolean) => {
    venueReqIdRef.current += 1;
    setVenueManual(manual);
    setVenueSearch("");
    setVenueResults([]);
    setVenueSearching(false);
    setVenueError("");
  };

  const handlePickVenue = (v: Venue, source: VenuePickSource, category?: string) => {
    const provider = venueProvider(v.id);
    venueMetaRef.current = { city: v.city, provider };
    venueReqIdRef.current += 1;
    captureEvent("venue_selected", { source, venue_provider: provider, city: v.city, has_date: Boolean(v.dateLabel), ...(category ? { category } : {}) });
    setVenue({ id: v.id, name: v.name, coords: v.coords, type: "venue", address: v.address, startDate: v.startDate, endDate: v.endDate });
    const eventDates = eventTripDates(v.startDate, v.endDate, localIsoDate(new Date()));
    if (eventDates) {
      setRoundTrip(true);
      handleDates({ ...eventDates, arriveBy: "", leaveAfter: "" }, false);
    }
    setVenueSearch("");
    setVenueSearching(false);
    setVenueError("");
    setVenueResults([]);
    selectedHotelRef.current = null;
    hotelResultsRef.current = [];
    hotelsKeyRef.current = "";
    resetPrewarm();
  };

  useEffect(() => {
    if (!window.location.search) return;
    import("@/src/utils/venue-link")
      .then(({ parseVenueLink }) => {
        const linked = parseVenueLink(window.location.search);
        if (!linked) return;
        window.history.replaceState(null, "", "/");
        handlePickVenue(linked, "events_page");
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canCompose = !!(departure && venue && checkin && (!roundTrip || checkout));

  const handleCompose = useCallback(async () => {
    if (!canCompose) return;
    setComposing(true);
    try {
      const [{ createBundle }, { writeTripCache }, { stayNights, tripTotal }] = await Promise.all([
        import("@/src/services/bundles"),
        import("@/src/utils/trip-cache"),
        import("@/src/utils/trip"),
      ]);
      const outbound = selectedOutboundRef.current;
      const ret = selectedReturnRef.current;
      const hotel = withHotel ? selectedHotelRef.current : null;
      const snapshot: BundleSnapshot = {
        departure,
        venue,
        checkin,
        checkout,
        roundTrip,
        outboundOption: outbound,
        returnOption: ret,
        selectedHotel: hotel,
        hotelOptIn: sameDay ? false : undefined,
        preference: "fast",
        arriveBy,
        leaveAfter,
        booked: {},
      };
      const id = await createBundle(snapshot);
      const nights = stayNights(checkin, stayCheckout);
      const total = tripTotal({ outbound, ret, hotel, nights, roundTrip, withHotel });
      captureEvent("bundle_composed", {
        round_trip: roundTrip,
        same_day: sameDay,
        hotel_nights: withHotel ? nights : 0,
        city: venueMetaRef.current?.city ?? null,
        venue_provider: venueMetaRef.current?.provider ?? null,
        outbound_mode: outbound?.mode ?? null,
        return_mode: roundTrip ? ret?.mode ?? null : null,
        preference: "fast",
        estimated_total_eur: total.total > 0 ? Math.round(total.total) : null,
      });
      writeTripCache({
        uuid: id,
        snapshot,
        outboundOptions: outboundOptionsRef.current,
        returnOptions: returnOptionsRef.current,
        optionsKey: optionsKeyRef.current,
        hotelResults: hotelResultsRef.current,
        hotelsKey: hotelsKeyRef.current,
        outboundTrains: [],
        returnTrains: [],
        outboundFlights: [],
        returnFlights: [],
        outTimesKey: "",
        retTimesKey: "",
        outPricesKey: "",
        retPricesKey: "",
      });
      router.push(`/${id}/voyage`);
    } catch {
      setComposing(false);
    }
  }, [canCompose, departure, venue, checkin, checkout, roundTrip, sameDay, withHotel, stayCheckout, arriveBy, leaveAfter, router]);

  return (
    <div>
      <section className="relative z-10 bg-nuit pb-14 pt-12 md:pb-20 md:pt-20">
        <div className="absolute inset-0 overflow-hidden">{heroBackground}</div>
        <div className="relative mx-auto max-w-6xl px-4 md:px-8">
          {heroHeading}

          <form
            id="search-card"
            onSubmit={(e) => {
              e.preventDefault();
              if (canCompose) void handleCompose();
            }}
            className="mt-8 grid gap-1 rounded-2xl bg-white p-2 shadow-[0_24px_48px_-16px_rgba(0,0,0,0.5)] md:grid-cols-[1fr_1.2fr_1fr_auto] md:items-center"
          >
            <SearchField
              id="departure"
              label="Tu pars d'où ?"
              icon={<IconPin size={18} />}
              placeholder="Adresse, gare ou ville"
              selected={departure?.name ?? null}
              query={depSearch}
              onQuery={(val) => {
                departureTouchedRef.current = true;
                setGeoError("");
                setDepSearch(val);
                if (val.length < 3) setDepResults([]);
              }}
              suggestions={[
                {
                  key: MY_POSITION,
                  title: locating ? "Localisation en cours…" : "Utiliser ma position",
                  subtitle: "Position actuelle de ton appareil",
                },
                ...(homeAddress ? [{ key: HOME, title: "Domicile", subtitle: `${homeAddress.label}, ${homeAddress.address}` }] : []),
                ...depResults.map((r, i) => ({ key: String(i), title: r.displayName.split(",")[0], subtitle: r.address || r.displayName })),
              ]}
              onPick={(k) => {
                if (k === MY_POSITION) {
                  if (!locating) void handleUseMyPosition("button");
                  return;
                }
                if (k === HOME && homeAddress) {
                  handlePickDeparture(homeSuggestion(homeAddress), "home_address");
                  return;
                }
                const r = depResults[Number(k)];
                if (r) handlePickDeparture(r);
              }}
              onClear={() => {
                departureTouchedRef.current = true;
                setDeparture(null);
                setDepSearch("");
                resetPrewarm();
              }}
            />
            <SearchField
              divided
              id="venue"
              label={venueManual ? "Où a lieu ton événement ?" : "Pour quel événement ?"}
              icon={venueManual ? <IconPin size={18} /> : <IconTicket size={18} />}
              placeholder={venueManual ? "Adresse, salle ou ville" : "Artiste, salle, stade ou ville"}
              selected={venue?.name ?? null}
              query={venueSearch}
              onQuery={(val) => {
                const prev = venueSearch.trim();
                const q = val.trim();
                setVenueSearch(val);
                if (q === prev) return;
                venueReqIdRef.current += 1;
                setVenueError("");
                if (q.length < VENUE_SEARCH_MIN_CHARS) {
                  setVenueResults([]);
                  setVenueSearching(false);
                  return;
                }
                const loaded = venueDepsRef.current;
                if (!loaded) {
                  setVenueResults([]);
                  setVenueSearching(true);
                  return;
                }
                const cachedAddresses = loaded.cachedAddressSearch(q);
                if (venueManual) {
                  setVenueResults(cachedAddresses ?? []);
                  setVenueSearching(cachedAddresses === undefined);
                  return;
                }
                const cachedEvents = loaded.cachedEventSearch(q);
                const events = cachedEvents ?? [];
                const addresses = cachedAddresses ?? [];
                setVenueResults(events.length || addresses.length ? loaded.mergeSuggestions(events, addresses, q) : []);
                setVenueSearching(cachedEvents === undefined || (events.length === 0 && cachedAddresses === undefined));
              }}
              suggestions={venueResults.map((v) => ({
                key: v.id,
                title: v.name,
                subtitle: [v.city, v.dateLabel].filter(Boolean).join(" · ") || v.address,
              }))}
              onPick={(k) => {
                const v = venueResults.find((x) => x.id === k);
                if (v) handlePickVenue(v, venueManual ? "manual" : "search");
              }}
              onClear={() => {
                venueMetaRef.current = null;
                venueReqIdRef.current += 1;
                setVenue(null);
                setVenueManual(false);
                setVenueSearch("");
                setVenueSearching(false);
                setVenueError("");
                setVenueResults([]);
                selectedHotelRef.current = null;
                hotelResultsRef.current = [];
                resetPrewarm();
              }}
              loading={venueSearching}
              error={venueError}
              emptyText={venueEmptyMessage(venueSearch, venueManual)}
              action={
                venueManual
                  ? { label: "Revenir à la recherche d'événement", onSelect: () => handleVenueManual(false), always: true }
                  : { label: "Tu ne trouves pas ton événement ? Saisis son adresse", onSelect: () => handleVenueManual(true) }
              }
            />
            <button
              type="button"
              onClick={() => setDatesOpen(true)}
              className="search-field group flex items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-page md:border-l md:border-line"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-page text-ink transition-colors group-focus-visible:bg-ink group-focus-visible:text-white">
                <IconCalendar size={18} />
              </span>
              <span className="min-w-0">
                <span className="block text-[12px] font-semibold text-slate-500">Quand ?</span>
                <span className={`block truncate text-[16px] font-semibold ${dateLabel ? "text-ink" : "font-medium text-slate-400"}`}>
                  {dateLabel || "Choisir les dates"}
                </span>
              </span>
            </button>
            <button
              type="submit"
              disabled={!canCompose || composing}
              className="flex h-12 items-center justify-center gap-2 rounded-xl bg-billet px-6 text-[16px] font-bold text-white transition-colors hover:bg-billet-600 disabled:opacity-45"
            >
              <IconSearch size={18} /> {composing ? "Préparation…" : "Voir mon voyage"}
            </button>
          </form>
          {geoError && (
            <p role="status" className="mt-3 text-[14px] text-white/85">
              {geoError}
            </p>
          )}
        </div>
      </section>

      {user && (
        <Suspense fallback={null}>
          <MyBundles />
        </Suspense>
      )}

      {reasons}

      <CityIdeas
        near={departure?.coords ?? null}
        initialIdeas={initialIdeas}
        onPick={(v, category) => {
          handlePickVenue(v, "home_ideas", category);
          const card = document.getElementById("search-card");
          if (!card) return;
          const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          card.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
          card.classList.remove("search-card-filled");
          void card.offsetWidth;
          card.classList.add("search-card-filled");
        }}
      />

      {datesOpen && (
        <Suspense fallback={null}>
          <DateRangePicker
            open={datesOpen}
            onClose={() => setDatesOpen(false)}
            roundTrip={roundTrip}
            onRoundTripChange={(v) => {
              setRoundTrip(v);
              if (!v) {
                setCheckout("");
                setLeaveAfter("");
              }
            }}
            value={{ checkin, checkout, arriveBy, leaveAfter }}
            onApply={handleDates}
            eventDates={eventDays(venue?.startDate, venue?.endDate)}
          />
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
