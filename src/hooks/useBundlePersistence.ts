"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState, type RefObject } from "react";
import { missingFields } from "@/src/utils/missing-fields";
import { useRouter } from "next/navigation";
import { captureEvent } from "@/src/lib/consent";
import type { BookedState, BundleSnapshot, Step, TripSummary } from "@/src/types";
import { STEPS, emptySnapshot } from "@/src/types";
import { createBundle, updateBundle, fetchBundle } from "@/src/services/bundles";
import { writeTripCache, type TripCache } from "@/src/utils/trip-cache";

type CacheData = Omit<TripCache, "uuid" | "snapshot">;

interface PersistenceParams {
  uuid?: string;
  step: Step;
  cached: TripCache | null;
  trip: TripSummary;
  pendingRouteIds?: TripCache["pendingRouteIds"];
  checkout: string;
  booked: BookedState;
  hotelOptIn: boolean;
  venueMetaRef: RefObject<{ city: string; provider: string } | null>;
  getCache: () => CacheData;
  onRestore: (data: BundleSnapshot) => void;
  onLoadFailed: () => void;
}

export function useBundlePersistence({
  uuid, step, cached, trip, checkout, booked, hotelOptIn, pendingRouteIds, venueMetaRef, getCache, onRestore, onLoadFailed,
}: PersistenceParams) {
  const router = useRouter();
  const [hydrated, setHydrated] = useState(!uuid || !!cached);
  const [loadFailed, setLoadFailed] = useState(false);
  const [composing, setComposing] = useState(false);
  const {
    departure, venue, checkin, roundTrip, outbound, ret, hotel, sameDay, withHotel,
    preference, arriveBy, leaveAfter, nights, total,
  } = trip;

  const buildSnapshot = useCallback(
    (): BundleSnapshot => ({
      departure, venue, checkin, checkout, roundTrip,
      outboundOption: outbound,
      returnOption: ret,
      selectedHotel: withHotel ? hotel : null,
      hotelOptIn: sameDay ? hotelOptIn : undefined,
      preference, arriveBy, leaveAfter, booked,
    }),
    [departure, venue, checkin, checkout, roundTrip, outbound, ret, hotel, withHotel, sameDay, hotelOptIn,
      preference, arriveBy, leaveAfter, booked],
  );

  const restore = useEffectEvent((data: BundleSnapshot) => {
    captureEvent("bundle_opened", { step, round_trip: data.roundTrip ?? true });
    onRestore({
      ...data,
      departure: data.departure ?? null,
      venue: data.venue ?? null,
      checkin: data.checkin ?? "",
      checkout: data.checkout ?? "",
      roundTrip: data.roundTrip ?? true,
      selectedHotel: data.selectedHotel ?? null,
      outboundOption: data.outboundOption ?? null,
      returnOption: data.returnOption ?? null,
    });
  });
  const fail = useEffectEvent(onLoadFailed);

  useEffect(() => {
    if (!uuid || hydrated) return;
    let cancelled = false;
    async function load(id: string) {
      await Promise.resolve();
      if (cancelled) return;
      try {
        const record = await fetchBundle(id);
        if (cancelled) return;
        if (!record) {
          router.replace("/");
          return;
        }
        restore(record.data ?? emptySnapshot());
      } catch {
        if (cancelled) return;
        fail();
        setLoadFailed(true);
      }
      setHydrated(true);
    }
    void load(uuid);
    return () => {
      cancelled = true;
    };
  }, [uuid, hydrated, router]);

  useEffect(() => {
    if (!uuid || !hydrated || loadFailed || pendingRouteIds) return;
    const snapshot = buildSnapshot();
    const t = setTimeout(() => {
      updateBundle(uuid, snapshot).catch(() => {});
    }, 600);
    return () => clearTimeout(t);
  }, [uuid, hydrated, loadFailed, pendingRouteIds, buildSnapshot]);

  const pathFor = useCallback(
    (s: Step, id = uuid) => {
      const segment = STEPS.find((x) => x.id === s)?.segment ?? "";
      if (!id) return "/";
      return segment ? `/${id}/${segment}` : `/${id}`;
    },
    [uuid]
  );

  const liveTripRef = useRef<{ buildSnapshot: () => BundleSnapshot; cache: CacheData } | null>(null);
  useEffect(() => {
    liveTripRef.current = { buildSnapshot, cache: { ...getCache(), pendingRouteIds } };
  });

  const rememberTrip = useCallback((id: string): BundleSnapshot | null => {
    const live = liveTripRef.current;
    if (!live) return null;
    const snapshot = live.buildSnapshot();
    writeTripCache({ ...live.cache, uuid: id, snapshot });
    return live.cache.pendingRouteIds ? null : snapshot;
  }, []);

  const go = useCallback(
    (s: Step) => {
      if (s !== "home" && !uuid) return;
      if (s === "book" && step === "trip") captureEvent("book_step_opened", { round_trip: roundTrip, with_hotel: withHotel && !!hotel });
      if (uuid && hydrated && !loadFailed) {
        const snapshot = rememberTrip(uuid);
        if (snapshot) updateBundle(uuid, snapshot).catch(() => {});
      }
      router.push(pathFor(s));
    },
    [uuid, hydrated, loadFailed, rememberTrip, router, pathFor, roundTrip, withHotel, hotel, step]
  );

  const missing = missingFields({ departure, venue, checkin, checkout, roundTrip });
  const canCompose = missing.length === 0;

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
  }, [canCompose, uuid, go, buildSnapshot, rememberTrip, roundTrip, sameDay, withHotel, nights, outbound, ret, preference, total.total, router, pathFor, venueMetaRef]);

  return { hydrated, go, canCompose, missing, composing, handleCompose };
}
