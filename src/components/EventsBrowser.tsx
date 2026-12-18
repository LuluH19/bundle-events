"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { Venue } from "@/src/types";
import { searchEventIdeas } from "@/src/services/events";
import { ALL_CITIES, EventFilters } from "@/src/components/EventFilters";
import { Chip, IconArrow, IconTicket } from "@/src/components/ui";
import { useEventDateFilter } from "@/src/hooks/useEventDateFilter";
import { cityAnchor } from "@/src/utils/constants/cities";
import { EVENT_CATEGORIES } from "@/src/utils/constants/event-categories";
import { featureMajorEvents } from "@/src/utils/algorithms/event-prominence";
import { isInDateWindow } from "@/src/utils/event-dates";
import { venueLink } from "@/src/utils/venue-link";

interface CityGroup {
  city: string;
  events: Venue[];
}

function EventCard({ venue, featured = false }: { venue: Venue; featured?: boolean }) {
  return (
    <li>
      <Link
        href={venueLink(venue)}
        prefetch={false}
        className={`flex h-full flex-col items-start gap-1 rounded-2xl bg-white p-4 transition-shadow ${featured ? "ring-2 ring-billet hover:ring-ink" : "ring-1 ring-line hover:ring-ink/40"}`}
      >
        <span className="flex w-full items-center justify-between gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-billet-soft text-billet">
            <IconTicket size={18} />
          </span>
          {featured && <Chip>À la une</Chip>}
        </span>
        <b className="mt-1 text-[15px] leading-snug text-ink">{venue.name}</b>
        {venue.address && <span className="text-[13px] text-slate-500">{venue.address}</span>}
        {venue.dateLabel && <span className="text-[13px] font-semibold text-slate-600">{venue.dateLabel}</span>}
        <span className="mt-auto flex items-center gap-1.5 pt-3 text-[14px] font-bold text-ink">
          Organiser mon voyage <IconArrow size={14} />
        </span>
      </Link>
    </li>
  );
}

export function EventsBrowser({ groups }: { groups: CityGroup[] }) {
  const cities = useMemo(() => groups.map((g) => g.city), [groups]);
  const [city, setCity] = useState(ALL_CITIES);
  const [category, setCategory] = useState("");
  const categoryLabel = EVENT_CATEGORIES.find((c) => c.id === category)?.label.toLowerCase();
  const dates = useEventDateFilter();
  const { dateWindow, period } = dates;
  const [found, setFound] = useState<Record<string, Venue[]>>({});
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const [retryTick, setRetryTick] = useState(0);
  const requested = useRef(new Set<string>());

  useEffect(() => {
    if (!dateWindow && !category) return;
    let cancelled = false;
    const requestedSet = requested.current;
    const inFlight = new Set<string>();
    const targets = city === ALL_CITIES ? cities : [city];
    for (const c of targets) {
      const key = `${c}|${category}|${dateWindow?.from ?? ""}|${dateWindow?.to ?? ""}`;
      if (requestedSet.has(key)) continue;
      requestedSet.add(key);
      inFlight.add(key);
      searchEventIdeas([c], category || undefined, dateWindow)
        .then((venues) => {
          inFlight.delete(key);
          if (!cancelled) setFound((prev) => ({ ...prev, [key]: venues.filter((v) => isInDateWindow(v, dateWindow)) }));
        })
        .catch(() => {
          inFlight.delete(key);
          if (!cancelled) setFailed((prev) => ({ ...prev, [key]: true }));
        });
    }
    return () => {
      cancelled = true;
      for (const key of inFlight) requestedSet.delete(key);
    };
  }, [city, category, dateWindow, cities, retryTick]);

  const filtering = !!dateWindow || !!category;
  const shown = city === ALL_CITIES ? groups.filter((g) => filtering || g.events.length > 0) : groups.filter((g) => g.city === city);
  const keyOf = (g: CityGroup) => (filtering ? `${g.city}|${category}|${dateWindow?.from ?? ""}|${dateWindow?.to ?? ""}` : "");
  const eventsOf = (g: CityGroup): Venue[] | undefined => (filtering ? found[keyOf(g)] : g.events);
  const lists = shown.map(eventsOf);
  const failures = shown.map((g) => filtering && failed[keyOf(g)] === true);
  const what = categoryLabel ? ` en ${categoryLabel}` : "";
  const when = period ? ` ${period}` : "";
  const nothingAtAll = filtering && lists.every((l, i) => !failures[i] && l !== undefined && l.length === 0);

  if (groups.length === 0) return null;

  return (
    <>
      <EventFilters
        className="mt-6"
        category={category}
        onCategoryChange={setCategory}
        city={city}
        cities={cities}
        onCityChange={setCity}
        dates={dates}
      />

      {nothingAtAll && (
        <p className="mt-8 text-[15px] text-slate-500">
          {`Aucun événement trouvé${what}${city === ALL_CITIES ? "" : ` à ${city}`}${when}. Essaie un autre filtre ou `}
          <Link href="/" className="font-semibold text-ink underline hover:text-billet">
            cherche directement ta salle
          </Link>
          .
        </p>
      )}

      {!nothingAtAll &&
        shown.map((g, i) => {
          const events = lists[i];
          const { featured, rest } = featureMajorEvents(events ?? []);
          const error = failures[i];
          const anchor = cityAnchor(g.city);
          return (
            <section key={g.city} id={anchor} aria-labelledby={`titre-${anchor}`} className="mt-10 scroll-mt-24 [content-visibility:auto] [contain-intrinsic-size:auto_140px]">
              <h2 id={`titre-${anchor}`} className="font-display text-[24px] font-extrabold text-ink md:text-[28px]">
                Événements à {g.city}
              </h2>
              {error && (
                <p role="alert" className="mt-4 text-[14px] text-slate-500">
                  {`On n'a pas pu charger les événements à ${g.city}. `}
                  <button
                    type="button"
                    onClick={() => {
                      requested.current.delete(keyOf(g));
                      setFailed((prev) => ({ ...prev, [keyOf(g)]: false }));
                      setRetryTick((n) => n + 1);
                    }}
                    className="font-semibold text-ink underline hover:text-billet"
                  >
                    Réessayer
                  </button>
                </p>
              )}
              {!error && events === undefined && (
                <div aria-busy="true" className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {[0, 1, 2].map((n) => (
                    <div key={n} className="h-36 animate-pulse rounded-2xl bg-mist" />
                  ))}
                </div>
              )}
              {events !== undefined && events.length === 0 && (
                <p className="mt-4 text-[14px] text-slate-500">{`Rien de prévu${what} à ${g.city}${when}.`}</p>
              )}
              {events !== undefined && events.length > 0 && (
                <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {featured.map((v) => (
                    <EventCard key={v.id} venue={v} featured />
                  ))}
                  {rest.map((v) => (
                    <EventCard key={v.id} venue={v} />
                  ))}
                </ul>
              )}
            </section>
          );
        })}
    </>
  );
}
