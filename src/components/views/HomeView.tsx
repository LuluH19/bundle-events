"use client";

import { useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import posthog from "posthog-js";
import type { HomeViewProps, LatLng, Venue } from "@/src/types";
import { searchEventIdeas } from "@/src/services/events";
import { EVENT_CATEGORIES } from "@/src/utils/constants/event-categories";
import { cityAnchor, EVENT_CITIES } from "@/src/utils/constants/cities";
import { nearestCity } from "@/src/utils/places";
import { IconArrow, IconCalendar, IconClose, IconPin, IconSearch, IconShare, IconSliders, IconTicket } from "@/src/components/ui";
import { MyBundles } from "@/src/components/MyBundles";
import { Dropdown } from "@/src/components/Dropdown";
import { useCurrentUser } from "@/src/hooks/useCurrentUser";

const SEARCH_MIN_CHARS = 2;

interface Suggestion {
  key: string;
  title: string;
  subtitle?: string;
}

interface SearchFieldProps {
  divided?: boolean;
  id: string;
  label: string;
  icon: ReactNode;
  placeholder: string;
  selected: string | null;
  query: string;
  onQuery: (v: string) => void;
  suggestions: Suggestion[];
  onPick: (key: string) => void;
  onClear: () => void;
  loading?: boolean;
  emptyText?: string;
  action?: SearchAction;
}

interface SearchAction {
  label: string;
  onSelect: () => void;
  always?: boolean;
}

function SearchField({ id, label, icon, placeholder, selected, query, onQuery, suggestions, onPick, onClear, divided, loading = false, emptyText, action }: SearchFieldProps) {
  const [focus, setFocus] = useState(false);
  const [active, setActive] = useState(0);
  const typed = query.trim().length >= SEARCH_MIN_CHARS;
  const showAction = !!action && (action.always || (typed && !loading));
  const showEmpty = !!emptyText && typed && !loading && suggestions.length === 0;
  const count = suggestions.length + (showAction ? 1 : 0);
  const open = focus && !selected && (count > 0 || loading);

  const runAction = () => {
    setActive(0);
    action?.onSelect();
  };

  const choose = (index: number) => {
    if (index < suggestions.length) onPick(suggestions[index].key);
    else if (showAction) runAction();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, count - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (count > 0) choose(Math.min(active, count - 1));
    } else if (e.key === "Escape") {
      setFocus(false);
    }
  };

  return (
    <div className="relative min-w-0">
      <div className={`search-field group flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-page ${divided ? "md:border-l md:border-line" : ""}`}>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-page text-ink transition-colors group-focus-within:bg-ink group-focus-within:text-white">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <label htmlFor={id} className="block text-[12px] font-semibold text-slate-500">
            {label}
          </label>
          {selected ? (
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-[16px] font-semibold text-ink">{selected}</span>
              <button type="button" onClick={onClear} aria-label={`Effacer : ${label}`} className="text-slate-400 hover:text-billet">
                <IconClose size={16} />
              </button>
            </div>
          ) : (
            <input
              id={id}
              value={query}
              autoComplete="off"
              role="combobox"
              aria-expanded={open}
              aria-controls={`${id}-list`}
              onChange={(e) => {
                onQuery(e.target.value);
                setActive(0);
              }}
              onFocus={() => setFocus(true)}
              onBlur={() => setTimeout(() => setFocus(false), 150)}
              onKeyDown={onKeyDown}
              placeholder={placeholder}
              className="w-full bg-transparent text-[16px] font-semibold text-ink outline-none placeholder:font-medium placeholder:text-slate-400"
            />
          )}
        </div>
      </div>
      {open && (
        <ul
          id={`${id}-list`}
          role="listbox"
          aria-busy={loading}
          className="absolute left-0 right-0 z-30 mt-1 max-h-64 overflow-auto rounded-2xl bg-white p-1.5 shadow-2xl ring-1 ring-line"
        >
          {loading && (
            <li role="presentation" className="flex items-center gap-2 px-3 py-2 text-[13px] text-slate-500">
              <span className="h-3 w-3 animate-spin rounded-full border-2 border-line border-t-billet" aria-hidden />
              Recherche…
            </li>
          )}
          {suggestions.map((s, i) => (
            <li key={s.key} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseDown={() => onPick(s.key)}
                className={`flex w-full items-start gap-2 rounded-lg px-3 py-2.5 text-left text-[14px] ${i === active ? "bg-page" : "hover:bg-page"}`}
              >
                <IconPin size={14} className="mt-0.5 shrink-0 text-billet" />
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-ink">{s.title}</span>
                  {s.subtitle && <span className="block truncate text-[12px] text-slate-500">{s.subtitle}</span>}
                </span>
              </button>
            </li>
          ))}
          {showEmpty && (
            <li role="presentation" className="px-3 py-2 text-[13px] text-slate-500">
              {emptyText}
            </li>
          )}
          {showAction && (
            <li role="option" aria-selected={active === suggestions.length}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  runAction();
                }}
                className={`w-full rounded-lg px-3 py-2.5 text-left text-[14px] font-semibold text-billet underline underline-offset-4 ${active === suggestions.length ? "bg-page" : "hover:bg-page"}`}
              >
                {action.label}
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

const MY_POSITION = "my-position";
const HOME = "home";

const CITIES = EVENT_CITIES;
const ALL_CITIES = "Toutes";
const ALL_CATEGORIES = { id: "", label: "Tout" };

function CityIdeas({ onPick, near }: { onPick: (v: Venue) => void; near: LatLng | null }) {
  const [chosenCity, setCity] = useState<string | null | undefined>(undefined);
  const nearby = near ? nearestCity(near, CITIES) : null;
  const city = chosenCity === undefined ? nearby : chosenCity;
  const [category, setCategory] = useState("");
  const [ideas, setIdeas] = useState<Record<string, Venue[]>>({});
  const key = `${category}|${city ?? ALL_CITIES}`;
  const results = ideas[key];
  const loading = results === undefined;
  const categoryLabel = EVENT_CATEGORIES.find((c) => c.id === category)?.label.toLowerCase();

  useEffect(() => {
    if (ideas[key] !== undefined) return;
    let cancelled = false;
    searchEventIdeas(city ? [city] : CITIES, category || undefined)
      .catch(() => [] as Venue[])
      .then((r) => {
        if (!cancelled) setIdeas((prev) => ({ ...prev, [key]: r }));
      });
    return () => {
      cancelled = true;
    };
  }, [city, category, key, ideas]);

  return (
    <section className="mx-auto max-w-6xl px-4 py-12 md:px-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-[26px] font-extrabold text-ink md:text-[32px]">Des idées de sortie</h2>
          {nearby && city === nearby && <p className="mt-1 text-[14px] text-slate-500">Autour de toi, à {nearby}</p>}
        </div>
        <Link
          href={city ? `/evenements#${cityAnchor(city)}` : "/evenements"}
          className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[14px] font-bold text-ink ring-1 ring-inset ring-line hover:bg-mist"
        >
          Voir tous les événements <IconArrow size={14} />
        </Link>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Dropdown
          label="Type"
          value={category}
          options={[ALL_CATEGORIES, ...EVENT_CATEGORIES].map((c) => ({ value: c.id, label: c.label }))}
          onChange={(next) => {
            posthog.capture("event_ideas_filtered", { city: city ?? ALL_CITIES, category: next || ALL_CATEGORIES.label });
            setCategory(next);
          }}
        />
        <Dropdown
          label="Ville"
          value={city ?? ALL_CITIES}
          options={[ALL_CITIES, ...CITIES].map((c) => ({ value: c, label: c }))}
          onChange={(value) => {
            const next = value === ALL_CITIES ? null : value;
            posthog.capture("event_ideas_filtered", { city: next ?? ALL_CITIES, category: category || ALL_CATEGORIES.label });
            setCity(next);
          }}
        />
      </div>
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {loading && [0, 1, 2, 3].map((i) => <div key={i} className="h-28 animate-pulse rounded-2xl bg-mist" />)}
        {!loading && results.length === 0 && (
          <p className="text-[14px] text-slate-500">
            {`Rien trouvé${categoryLabel ? ` en ${categoryLabel}` : ""}${city ? ` à ${city}` : ""} pour l'instant.`} Tape directement le nom de la salle plus haut.
          </p>
        )}
        {!loading &&
          results.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => onPick(v)}
              className="flex h-full flex-col items-start gap-1 rounded-2xl bg-white p-4 text-left ring-1 ring-line transition-shadow hover:ring-ink/40"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-billet-soft text-billet">
                <IconTicket size={18} />
              </span>
              <b className="mt-1 text-[15px] leading-snug text-ink">{v.name}</b>
              <span className="mt-auto pt-2 text-[13px] text-slate-500">
                {v.city}
                {v.dateLabel ? ` · ${v.dateLabel}` : ""}
              </span>
            </button>
          ))}
      </div>
    </section>
  );
}

const REASONS = [
  { icon: IconSearch, title: "Une recherche au lieu de cinq sites", text: "Trajet porte à porte, hôtel et retour réunis, sans jongler entre les onglets." },
  { icon: IconSliders, title: "Un voyage complet, tout est modifiable", text: "On te propose le plus rapide, le moins cher ou le plus vert. Tu changes ce que tu veux." },
  { icon: IconShare, title: "Un lien pour toute ta bande", text: "Partage ton voyage en un lien ou un QR code. Chacun voit le même plan." },
];

export function HomeView(props: HomeViewProps) {
  const {
    departure,
    venue,
    depSearch,
    setDepSearch,
    depResults,
    onPickDeparture,
    onClearDeparture,
    onUseMyPosition,
    homeAddress,
    onUseHome,
    locating,
    geoError,
    venueSearch,
    setVenueSearch,
    venueResults,
    venueSearching,
    venueManual,
    onVenueManual,
    onPickVenue,
    onClearVenue,
    dateLabel,
    onOpenDates,
    canCompose,
    composing,
    onCompose,
  } = props;
  const user = useCurrentUser();

  return (
    <div>
      <section className="relative z-10 bg-nuit pb-14 pt-12 md:pb-20 md:pt-20">
        <div className="absolute inset-0 overflow-hidden">
          <Image src="/images/concert-crowd-hd.jpg" alt="" fill priority sizes="100vw" className="object-cover" />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(22,21,58,0.78),rgba(22,21,58,0.9))]" />
        </div>
        <div className="relative mx-auto max-w-6xl px-4 md:px-8">
          <span className="eyebrow text-white/70">Concerts · matchs · festivals</span>
          <h1 className="mt-3 max-w-[16ch] font-display text-[40px] font-extrabold leading-[1] tracking-[-0.02em] text-white md:text-[64px]">
            Tu as ton billet ? On s&apos;occupe du reste.
          </h1>

          <form
            id="search-card"
            onSubmit={(e) => {
              e.preventDefault();
              if (canCompose) onCompose();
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
              onQuery={setDepSearch}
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
                  if (!locating) onUseMyPosition();
                  return;
                }
                if (k === HOME) {
                  onUseHome();
                  return;
                }
                const r = depResults[Number(k)];
                if (r) onPickDeparture(r);
              }}
              onClear={onClearDeparture}
            />
            <SearchField
              divided
              id="venue"
              label={venueManual ? "Où a lieu ton événement ?" : "Pour quel événement ?"}
              icon={venueManual ? <IconPin size={18} /> : <IconTicket size={18} />}
              placeholder={venueManual ? "Adresse, salle ou ville" : "Artiste, festival, salle, ville…"}
              selected={venue?.name ?? null}
              query={venueSearch}
              onQuery={setVenueSearch}
              suggestions={venueResults.map((v) => ({
                key: v.id,
                title: v.name,
                subtitle: [v.city, v.dateLabel].filter(Boolean).join(" · ") || v.address,
              }))}
              onPick={(k) => {
                const v = venueResults.find((x) => x.id === k);
                if (v) onPickVenue(v, venueManual ? "manual" : "search");
              }}
              onClear={onClearVenue}
              loading={venueSearching}
              emptyText={venueManual ? "Aucune adresse trouvée. Essaie avec la ville ou le code postal." : "Aucun événement trouvé pour cette recherche."}
              action={
                venueManual
                  ? { label: "Revenir à la recherche d'événement", onSelect: () => onVenueManual(false), always: true }
                  : { label: "Tu ne trouves pas ton événement ? Saisis son adresse", onSelect: () => onVenueManual(true) }
              }
            />
            <button
              type="button"
              onClick={onOpenDates}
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

      {user && <MyBundles />}

      <section className="mx-auto max-w-6xl px-4 pt-12 md:px-8">
        <div className="grid gap-3 md:grid-cols-3">
          {REASONS.map((r) => (
            <div key={r.title} className="grid gap-1.5 rounded-2xl bg-white p-5 ring-1 ring-line">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-ember-soft text-ember">
                <r.icon size={20} />
              </span>
              <b className="text-[16px] text-ink">{r.title}</b>
              <p className="text-[14px] text-slate-500">{r.text}</p>
            </div>
          ))}
        </div>
      </section>

      <CityIdeas
        near={departure?.coords ?? null}
        onPick={(v) => {
          onPickVenue(v, "home_ideas");
          const card = document.getElementById("search-card");
          if (!card) return;
          const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          card.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
          card.classList.remove("search-card-filled");
          void card.offsetWidth;
          card.classList.add("search-card-filled");
        }}
      />

    </div>
  );
}
