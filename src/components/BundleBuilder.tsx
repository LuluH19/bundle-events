"use client";

import { lazy, Suspense, useEffect, useState, useMemo, useCallback, type ReactNode } from "react";
import type { BookedState, BookingKey, BundleSnapshot, Location, PanelKind, Step, TripPreference, TripSummary, Venue } from "@/src/types";
import { useDepartureSearch } from "@/src/hooks/useDepartureSearch";
import { useVenueSearch } from "@/src/hooks/useVenueSearch";
import { useHotelSearch } from "@/src/hooks/useHotelSearch";
import { useRouteOptions } from "@/src/hooks/useRouteOptions";
import { useBundlePersistence } from "@/src/hooks/useBundlePersistence";
import { dateOnly, formatDay, isSameDayTrip } from "@/src/utils/date";
import { stayNights, tripTotal } from "@/src/utils/trip";
import { readTripCache } from "@/src/utils/trip-cache";
import { captureEvent } from "@/src/lib/consent";
import { HomeView } from "@/src/components/views/HomeView";
import type { Panel } from "@/src/components/trip/TripPanels";
import { loadingCopy } from "@/src/utils/loading";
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

function datesFrom(snapshot?: BundleSnapshot): DateSelection {
  return {
    checkin: snapshot?.checkin ?? "",
    checkout: snapshot?.checkout ?? "",
    arriveBy: snapshot?.arriveBy ?? "",
    leaveAfter: snapshot?.leaveAfter ?? "",
  };
}

export default function BundleBuilder({ uuid, step, initialIdeas, header, footer, heroBackground }: BundleBuilderProps) {
  const [cached] = useState(() => readTripCache(uuid));
  const snap = cached?.snapshot;
  const [departure, setDeparture] = useState<Location | null>(snap?.departure ?? null);
  const [venue, setVenue] = useState<Location | null>(snap?.venue ?? null);
  const [dates, setDates] = useState(() => datesFrom(snap));
  const { checkin, checkout, arriveBy, leaveAfter } = dates;
  const [roundTrip, setRoundTrip] = useState(snap?.roundTrip ?? true);
  const [preference, setPreference] = useState<TripPreference | null>(snap && snap.preference !== undefined ? snap.preference : "fast");
  const [booked, setBooked] = useState<BookedState>(snap?.booked ?? {});

  const [panel, setPanel] = useState<Panel>(null);
  const [shareOpen, setShareOpen] = useState(false);

  // Pre-warm the map engine on desktop trip/book views in parallel with lazy view chunks.
  useEffect(() => {
    if (step !== "trip" && step !== "book") return;
    if (typeof window === "undefined" || !window.matchMedia?.("(min-width: 1024px)").matches) return;
    void import("@/src/lib/map-engine").then((m) => m.loadMapEngine()).catch(() => {});
  }, [step]);
  const openShare = useCallback(() => {
    captureEvent("bundle_share_opened", { step });
    setShareOpen(true);
  }, [step]);

  const unbook = (keys: BookingKey[]) =>
    setBooked((b) => {
      const next = { ...b };
      keys.forEach((k) => delete next[k]);
      return next;
    });

  function manualChoice(key: BookingKey) {
    setPreference(null);
    unbook([key]);
  }

  const hotels = useHotelSearch({
    cached, venue, checkin, checkout, roundTrip, preference,
    onManualChoice: () => manualChoice("hotel"),
    onRemove: () => unbook(["hotel"]),
  });
  const { sameDay, withHotel, stayCheckout, dayTrip, returnDate, nights, selectedHotel } = hotels;
  const routes = useRouteOptions({
    uuid, cached, step, departure, venue, checkin, returnDate, arriveBy, leaveAfter,
    dayTrip, preference, booked, onManualChoice: manualChoice,
  });
  const { outbound, ret, optionsLoading } = routes.summary;

  const venueSearch = useVenueSearch(step, uuid, (next, eventDates) => {
    setVenue(next);
    if (eventDates) {
      setRoundTrip(true);
      handleDates(eventDates, false);
    }
    hotels.changeVenue(next);
    routes.reset(!!(departure && next));
    setBooked({});
  });

  function handleRoundTrip(value: boolean) {
    setRoundTrip(value);
    if (!value) setDates((prev) => ({ ...prev, checkout: "", leaveAfter: "" }));
    setBooked({});
  }

  function handleDates(d: DateSelection, track = true) {
    const changed = d.checkin !== dateOnly(checkin) || d.checkout !== dateOnly(checkout);
    const timesChanged = changed || d.arriveBy !== arriveBy || d.leaveAfter !== leaveAfter;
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
    setDates(d);
    routes.changeDates(timesChanged);
    if (changed) {
      hotels.changeDates(isSameDayTrip(true, d.checkin, d.checkout));
      setBooked({});
    }
  }

  const handlePreference = (p: TripPreference) => {
    captureEvent("preference_selected", { preference: p });
    setPreference(p);
    const changed = routes.applyPreference(p);
    if (hotels.applyPreference(p)) changed.push("hotel");
    unbook(changed);
  };

  const handleToggleBooked = (key: BookingKey) => {
    const value = !booked[key];
    captureEvent("booking_marked", { item: key, booked: value });
    setBooked((b) => ({ ...b, [key]: value }));
  };

  const dateLabel = useMemo(() => {
    if (!checkin) return "";
    if (!roundTrip || !checkout) return capitalize(formatDay(checkin));
    if (dayTrip) return `${capitalize(formatDay(checkin))}, aller-retour dans la journée`;
    return `${capitalize(formatDay(checkin))} → ${formatDay(sameDay ? stayCheckout : checkout)}`;
  }, [checkin, checkout, roundTrip, sameDay, dayTrip, stayCheckout]);

  const trip: TripSummary = useMemo(
    () => ({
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
      preference,
      arriveBy,
      leaveAfter,
      ...routes.summary,
      hotel: withHotel ? selectedHotel : null,
      hotelLoading: hotels.hotelLoading,
      hotelError: hotels.hotelError,
      total: tripTotal({ outbound, ret, hotel: selectedHotel, nights, roundTrip, withHotel }),
    }),
    [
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
      preference,
      arriveBy,
      leaveAfter,
      routes.summary,
      selectedHotel,
      hotels.hotelLoading,
      hotels.hotelError,
      outbound,
      ret,
    ],
  );

  const { hydrated, go, missing, composing, handleCompose } = useBundlePersistence({
    uuid, step, cached, trip, checkout, booked, hotelOptIn: hotels.hotelOptIn,
    venueMetaRef: venueSearch.venueMetaRef,
    pendingRouteIds: routes.pendingRouteIds,
    getCache: () => ({ ...routes.getCache(), ...hotels.getCache() }),
    onLoadFailed: routes.loadFailed,
    onRestore(data) {
      setDeparture(data.departure);
      setVenue(data.venue);
      setDates(datesFrom(data));
      setRoundTrip(data.roundTrip);
      setPreference(data.preference === undefined ? "fast" : data.preference);
      setBooked(data.booked ?? {});
      routes.restore(data);
      hotels.restore(data);
    },
  });

  const departureSearch = useDepartureSearch(step === "home" && hydrated, departure, (next) => {
    setDeparture(next);
    routes.reset(!!(next && venue));
    setBooked({});
  });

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
            {...departureSearch.fields}
            {...venueSearch.fields}
            dateLabel={dateLabel}
            onOpenDates={() => openPanel("dates")}
            roundTrip={roundTrip}
            missingFields={missing}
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
              onAddHotel={hotels.onAddHotel}
              onRemoveHotel={hotels.onRemoveHotel}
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
              onAddHotel={hotels.onAddHotel}
              onRemoveHotel={hotels.onRemoveHotel}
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
            dates={dates}
            stayCheckout={stayCheckout}
            onDates={handleDates}
            {...routes.panel}
            {...hotels.panel}
            venue={venue}
            preference={preference ?? "fast"}
          />
        </Suspense>
      )}

      {shareOpen && uuid && (
        <Suspense fallback={null}>
          <SaveBundleModal
            bundleId={uuid}
            step={step === "trip" ? "trip" : "book"}
            trip={trip}
            booked={booked}
            onClose={() => setShareOpen(false)}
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
