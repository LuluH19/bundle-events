"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Venue } from "@/src/types";
import { searchEventIdeas } from "@/src/services/events";
import { Dropdown } from "@/src/components/Dropdown";
import { EventDateFilter } from "@/src/components/EventDateFilter";
import { IconArrow, IconTicket } from "@/src/components/ui";
import { useEventDateFilter } from "@/src/hooks/useEventDateFilter";
import { cityAnchor } from "@/src/utils/constants/cities";
import { EVENT_CATEGORIES } from "@/src/utils/constants/event-categories";
import { isInDateWindow } from "@/src/utils/event-dates";
import { venueLink } from "@/src/utils/venue-link";

const ALL_CITIES = "Toutes";
const ALL_CATEGORIES = { id: "", label: "Tout" };

interface CityGroup {
  city: string;
  events: Venue[];
}

function EventCard({ venue }: { venue: Venue }) {
  return (
    <li>
      <Link
        href={venueLink(venue)}
        prefetch={false}
        className="flex h-full flex-col items-start gap-1 rounded-2xl bg-white p-4 ring-1 ring-line transition-shadow hover:ring-ink/40"
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-billet-soft text-billet">
          <IconTicket size={18} />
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
  const [city, setCity] = useState(ALL_CITIES);
  const [category, setCategory] = useState("");
  const categoryLabel = EVENT_CATEGORIES.find((c) => c.id === category)?.label.toLowerCase();
  const dates = useEventDateFilter();
  const { dateWindow, period } = dates;
  const [found, setFound] = useState<Record<string, Venue[]>>({});
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const requested = useRef(new Set<string>());
  const shown = city === ALL_CITIES ? groups : groups.filter((g) => g.city === city);

  useEffect(() => {
    if (!dateWindow && !category) return;
    const cities = city === ALL_CITIES ? groups.map((g) => g.city) : [city];
    for (const c of cities) {
      const key = `${c}|${category}|${dateWindow?.from ?? ""}|${dateWindow?.to ?? ""}`;
      if (requested.current.has(key)) continue;
      requested.current.add(key);
      searchEventIdeas([c], category || undefined, dateWindow)
        .then((venues) => setFound((prev) => ({ ...prev, [key]: venues.filter((v) => isInDateWindow(v, dateWindow)) })))
        .catch(() => setFailed((prev) => ({ ...prev, [key]: true })));
    }
  }, [city, category, dateWindow, groups, failed]);

  const filtering = !!dateWindow || !!category;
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
      <div role="group" aria-label="Filtrer les événements" className="mt-6 flex flex-wrap items-center gap-2">
        <Dropdown
          label="Type"
          value={category}
          options={[ALL_CATEGORIES, ...EVENT_CATEGORIES].map((c) => ({ value: c.id, label: c.label }))}
          onChange={setCategory}
        />
        <Dropdown
          label="Ville"
          value={city}
          options={[ALL_CITIES, ...groups.map((g) => g.city)].map((c) => ({ value: c, label: c }))}
          onChange={setCity}
        />
        <EventDateFilter filter={dates} />
      </div>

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
          const error = failures[i];
          const anchor = cityAnchor(g.city);
          return (
            <section key={g.city} id={anchor} aria-labelledby={`titre-${anchor}`} className="mt-10 scroll-mt-24">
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
                  {events.map((v) => (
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
