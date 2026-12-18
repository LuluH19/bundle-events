"use client";

import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import Link from "next/link";
import { captureEvent } from "@/src/lib/consent";
import type { HomeViewProps, LatLng, Venue } from "@/src/types";
import { EVENT_CATEGORIES } from "@/src/utils/constants/event-categories";
import { cityAnchor, EVENT_CITIES } from "@/src/utils/constants/cities";
import { nearestCity } from "@/src/utils/places";
import { ideaPickedMessage } from "@/src/utils/idea-pick";
import { MISSING_NOTICE_ID } from "@/src/utils/missing-fields";
import { Chip, IconArrow, IconCalendar, IconClose, IconPin, IconSearch, IconShare, IconSliders, IconTicket } from "@/src/components/ui";
import { ALL_CATEGORIES, ALL_CITIES, EventFilters } from "@/src/components/EventFilters";
import { featureMajorEvents } from "@/src/utils/algorithms/event-prominence";
import { useEventDateFilter } from "@/src/hooks/useEventDateFilter";
import { useCurrentUser } from "@/src/hooks/useCurrentUser";
import { useMissingFieldsPrompt } from "@/src/hooks/useMissingFieldsPrompt";
import { useSuggestionsShown } from "@/src/hooks/useSuggestionsShown";
import { resolveSearchFieldState, venueEmptyMessage } from "@/src/utils/venue-search";

const MyBundles = lazy(() => import("@/src/components/MyBundles").then((m) => ({ default: m.MyBundles })));

interface Suggestion {
  key: string;
  title: string;
  subtitle?: string;
}

interface SearchFieldProps {
  /** The field may show a home address: PostHog autocapture and replay skip it. */
  personal?: boolean;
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
  error?: string;
  action?: SearchAction;
  editable?: boolean;
  /** Flagged by a blocked « Voir mon voyage »: red outline, described by the notice. */
  invalid?: boolean;
  onSuggestionsShown?: (count: number) => void;
}

interface SearchAction {
  label: string;
  onSelect: () => void;
  always?: boolean;
}

export function SearchField({ id, label, icon, placeholder, selected, query, onQuery, suggestions, onPick, onClear, divided, loading = false, emptyText, error, action, editable = false, invalid = false, personal = false, onSuggestionsShown }: SearchFieldProps) {
  const [focus, setFocus] = useState(false);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (blurTimer.current) clearTimeout(blurTimer.current);
    },
    [],
  );
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(false);
  const { showValue, showError, showEmpty, showAction, count, open } = resolveSearchFieldState({
    focus,
    selected,
    editable,
    editing,
    query,
    suggestionsCount: suggestions.length,
    loading,
    error,
    emptyText,
    hasAction: Boolean(action),
    actionAlways: action?.always,
  });

  const safeActive = count > 0 ? Math.min(active, count - 1) : -1;

  const commitShown = useSuggestionsShown(
    open,
    loading,
    suggestions.map((s) => s.key),
    onSuggestionsShown,
  );

  const pick = (key: string) => {
    commitShown();
    onPick(key);
  };

  const runAction = () => {
    commitShown();
    setActive(0);
    action?.onSelect();
  };

  const choose = (index: number) => {
    if (index < suggestions.length) pick(suggestions[index].key);
    else if (showAction) runAction();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open) {
      if (e.key === "Escape") setEditing(false);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (count > 0) setActive((a) => Math.min(a + 1, count - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (count > 0) setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (safeActive >= 0) choose(safeActive);
    } else if (e.key === "Escape") {
      commitShown();
      setFocus(false);
      setEditing(false);
    }
  };

  return (
    <div className={`relative min-w-0 ${personal ? "ph-no-capture" : ""}`}>
      <div
        onClick={() => inputRef.current?.focus()}
        className={`search-field group flex items-center gap-3 rounded-xl px-3 py-2.5 ${showValue ? "" : "cursor-text hover:bg-page"} ${divided ? "md:border-l md:border-line" : ""} ${invalid ? "search-field-missing" : ""}`}
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-page text-ink transition-colors group-focus-within:bg-ink group-focus-within:text-white">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <label htmlFor={id} className="block text-[12px] font-semibold text-slate-500">
            {label}
          </label>
          {showValue ? (
            <div className="flex items-center gap-2">
              {editable ? (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  aria-label={`Modifier : ${label} ${selected}`}
                  className="min-w-0 flex-1 cursor-text truncate text-left text-[16px] font-semibold text-ink"
                >
                  {selected}
                </button>
              ) : (
                <span className="min-w-0 flex-1 truncate text-[16px] font-semibold text-ink">{selected}</span>
              )}
              <button type="button" onClick={onClear} aria-label={`Effacer : ${label}`} className="text-slate-400 hover:text-billet">
                <IconClose size={16} />
              </button>
            </div>
          ) : (
            <input
              ref={inputRef}
              id={id}
              value={query}
              autoComplete="off"
              role="combobox"
              aria-expanded={open}
              aria-controls={open && count > 0 ? `${id}-list` : undefined}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? MISSING_NOTICE_ID : undefined}
              onChange={(e) => {
                setFocus(true);
                onQuery(e.target.value);
                setActive(0);
              }}
              autoFocus={editing}
              onFocus={(e) => {
                // A blur just before (tap on « Voir mon voyage ») must not close the list we reopen.
                if (blurTimer.current) clearTimeout(blurTimer.current);
                setFocus(true);
                if (editing) e.currentTarget.select();
              }}
              onBlur={() => {
                commitShown();
                blurTimer.current = setTimeout(() => {
                  setFocus(false);
                  setEditing(false);
                }, 150);
              }}
              onKeyDown={onKeyDown}
              placeholder={placeholder}
              className="w-full bg-transparent text-[16px] font-semibold text-ink outline-none placeholder:font-medium placeholder:text-slate-400"
            />
          )}
        </div>
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {open ? (loading ? "Recherche…" : showEmpty ? emptyText : "") : ""}
      </p>
      {open && (
        <div className="absolute left-0 right-0 z-30 mt-1 max-h-64 overflow-auto rounded-2xl bg-white p-1.5 shadow-2xl ring-1 ring-line">
          {loading && (
            <p className="flex items-center gap-2 px-3 py-2 text-[13px] text-slate-500">
              <span className="h-3 w-3 rounded-full border-2 border-line border-t-billet motion-safe:animate-spin" aria-hidden />
              Recherche…
            </p>
          )}
          {showError && (
            <p
              role="alert"
              className={`rounded-lg bg-billet-soft px-3 py-2 text-[13px] font-medium text-ember-ink ${count > 0 ? "mb-1" : ""}`}
            >
              {error}
            </p>
          )}
          {showEmpty && <p className="px-3 py-2 text-[13px] text-slate-500">{emptyText}</p>}
          {count > 0 && (
            <ul id={`${id}-list`} role="listbox" aria-label={label} aria-busy={loading}>
              {suggestions.map((s, i) => (
                <li key={s.key} role="option" aria-selected={i === safeActive}>
                  <button
                    type="button"
                    onMouseDown={() => pick(s.key)}
                    className={`flex w-full items-start gap-2 rounded-lg px-3 py-2.5 text-left text-[14px] ${i === safeActive ? "bg-page" : "hover:bg-page"}`}
                  >
                    <IconPin size={14} className="mt-0.5 shrink-0 text-billet" />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-ink">{s.title}</span>
                      {s.subtitle && <span className="block truncate text-[12px] text-slate-500">{s.subtitle}</span>}
                    </span>
                  </button>
                </li>
              ))}
              {showAction && action && (
                <li role="option" aria-selected={safeActive === suggestions.length}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      runAction();
                    }}
                    className={`w-full rounded-lg px-3 py-2.5 text-left text-[14px] font-semibold text-billet underline underline-offset-4 ${safeActive === suggestions.length ? "bg-page" : "hover:bg-page"}`}
                  >
                    {action.label}
                  </button>
                </li>
              )}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export function DatesField({
  label,
  onOpen,
  invalid = false,
  buttonRef,
  expanded,
}: {
  label: string;
  onOpen: () => void;
  invalid?: boolean;
  buttonRef?: Ref<HTMLButtonElement>;
  expanded?: boolean;
}) {
  return (
    <button
      ref={buttonRef}
      id="dates"
      type="button"
      aria-haspopup="dialog"
      aria-expanded={expanded}
      onClick={onOpen}
      aria-describedby={invalid ? MISSING_NOTICE_ID : undefined}
      className={`search-field group flex items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-page md:border-l md:border-line ${invalid ? "search-field-missing" : ""}`}
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-page text-ink transition-colors group-focus-visible:bg-ink group-focus-visible:text-white">
        <IconCalendar size={18} />
      </span>
      <span className="min-w-0">
        <span className="block text-[12px] font-semibold text-slate-500">Quand ?</span>
        <span className={`block truncate text-[16px] font-semibold ${label ? "text-ink" : "font-medium text-slate-400"}`}>{label || "Choisir les dates"}</span>
      </span>
    </button>
  );
}

/**
 * Stays clickable while a field is missing (`aria-disabled`, dimmed) so the
 * form can say what is missing; only `composing` really disables it.
 */
export function ComposeButton({ canCompose, composing }: { canCompose: boolean; composing: boolean }) {
  return (
    <button
      type="submit"
      aria-disabled={!canCompose || undefined}
      disabled={composing}
      className="flex h-12 items-center justify-center gap-2 rounded-xl bg-billet px-6 text-[16px] font-bold text-white transition-colors hover:bg-billet-600 disabled:opacity-45 aria-disabled:opacity-45 aria-disabled:hover:bg-billet"
    >
      <IconSearch size={18} /> {composing ? "Préparation…" : "Voir mon voyage"}
    </button>
  );
}

/**
 * Always mounted so screen readers announce the text when it appears. Sits
 * above the search card: the suggestion lists open downwards and would cover it.
 */
export function MissingFieldsNotice({ message }: { message: string }) {
  return (
    <p id={MISSING_NOTICE_ID} aria-live="polite" className={message ? "mt-6 -mb-5 text-[14px] font-semibold text-white" : "sr-only"}>
      {message}
    </p>
  );
}

const MY_POSITION = "my-position";
const HOME = "home";

const CITIES = EVENT_CITIES;

export function CityIdeas({ onPick, near, initialIdeas }: { onPick: (v: Venue, category: string) => void; near: LatLng | null; initialIdeas?: Venue[] }) {
  const [chosenCity, setCity] = useState<string | null | undefined>(undefined);
  const nearby = near ? nearestCity(near, CITIES) : null;
  const city = chosenCity === undefined ? nearby : chosenCity;
  const [category, setCategory] = useState("");
  const dates = useEventDateFilter();
  const { dateWindow, period } = dates;
  const [ideas, setIdeas] = useState<Record<string, Venue[]>>((): Record<string, Venue[]> =>
    initialIdeas?.length ? { [`|${ALL_CITIES}||`]: initialIdeas } : {},
  );
  const [failedKeys, setFailedKeys] = useState<Record<string, boolean>>({});
  const loadedKeysRef = useRef<Set<string>>(new Set(initialIdeas?.length ? [`|${ALL_CITIES}||`] : []));
  const key = `${category}|${city ?? ALL_CITIES}|${dateWindow?.from ?? ""}|${dateWindow?.to ?? ""}`;
  const results = ideas[key];
  const failed = failedKeys[key] === true;
  const loading = results === undefined && !failed;
  const categoryLabel = EVENT_CATEGORIES.find((c) => c.id === category)?.label.toLowerCase();
  const ordered = useMemo(() => {
    const { featured, rest } = featureMajorEvents(results ?? []);
    return [...featured.map((v) => ({ v, featured: true })), ...rest.map((v) => ({ v, featured: false }))];
  }, [results]);

  useEffect(() => {
    if (loadedKeysRef.current.has(key)) return;
    let cancelled = false;
    import("@/src/services/events")
      .then(({ searchEventIdeas }) => searchEventIdeas(city ? [city] : CITIES, category || undefined, dateWindow))
      .then((r) => {
        if (cancelled) return;
        loadedKeysRef.current.add(key);
        setFailedKeys((prev) => (prev[key] ? { ...prev, [key]: false } : prev));
        setIdeas((prev) => ({ ...prev, [key]: r }));
      })
      .catch(() => {
        if (!cancelled) setFailedKeys((prev) => ({ ...prev, [key]: true }));
      });
    return () => {
      cancelled = true;
    };
  }, [city, category, dateWindow, key]);

  return (
    <section className="mx-auto max-w-6xl px-4 py-12 md:px-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-[26px] font-extrabold text-ink md:text-[32px]">Des idées de sortie</h2>
          {nearby && city === nearby && <p className="mt-1 text-[14px] text-slate-500">Autour de toi, à {nearby}</p>}
        </div>
        <Link
          href={city ? `/evenements#${cityAnchor(city)}` : "/evenements"}
          prefetch={false}
          className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[14px] font-bold text-ink ring-1 ring-inset ring-line hover:bg-mist"
        >
          Voir tous les événements <IconArrow size={14} />
        </Link>
      </div>
      <EventFilters
        className="mt-4"
        category={category}
        onCategoryChange={(next) => {
          captureEvent("event_ideas_filtered", { city: city ?? ALL_CITIES, category: next || ALL_CATEGORIES.label, date: dates.preset });
          setCategory(next);
        }}
        city={city ?? ALL_CITIES}
        cities={CITIES}
        onCityChange={(value) => {
          const next = value === ALL_CITIES ? null : value;
          captureEvent("event_ideas_filtered", { city: next ?? ALL_CITIES, category: category || ALL_CATEGORIES.label, date: dates.preset });
          setCity(next);
        }}
        dates={dates}
        onPresetChange={(next) =>
          captureEvent("event_ideas_filtered", { city: city ?? ALL_CITIES, category: category || ALL_CATEGORIES.label, date: next })
        }
      />
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {loading && [0, 1, 2, 3].map((i) => <div key={i} className="h-28 animate-pulse rounded-2xl bg-mist" />)}
        {!loading && (results?.length ?? 0) === 0 && (
          <p className="text-[14px] text-slate-500">
            {`Rien trouvé${categoryLabel ? ` en ${categoryLabel}` : ""}${city ? ` à ${city}` : ""}${period ? ` ${period}` : " pour l'instant"}.`} Tape directement le nom de la salle plus haut.
          </p>
        )}
        {!loading &&
          ordered.map(({ v, featured }) => (
            <button
              key={v.id}
              type="button"
              onClick={() => onPick(v, category || ALL_CATEGORIES.label)}
              className={`flex h-full flex-col items-start gap-1 rounded-2xl bg-white p-4 text-left transition-shadow ${featured ? "ring-2 ring-billet hover:ring-ink" : "ring-1 ring-line hover:ring-ink/40"}`}
            >
              <span className="flex w-full items-center justify-between gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-billet-soft text-billet">
                  <IconTicket size={18} />
                </span>
                {featured && <Chip>À la une</Chip>}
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
    venueError,
    venueManual,
    onVenueManual,
    onPickVenue,
    onClearVenue,
    dateLabel,
    onOpenDates,
    roundTrip,
    missingFields,
    composing,
    onCompose,
    initialIdeas,
    heroBackground,
  } = props;
  const user = useCurrentUser();
  const [pickedIdea, setPickedIdea] = useState<string | null>(null);
  const canCompose = missingFields.length === 0;
  const missingPrompt = useMissingFieldsPrompt(missingFields, { departureQuery: depSearch, venueQuery: venueSearch, venueManual, roundTrip });

  return (
    <div>
      <section className="relative z-10 bg-nuit pb-14 pt-12 md:pb-20 md:pt-20">
        <div className="absolute inset-0 overflow-hidden">{heroBackground}</div>
        <div className="relative mx-auto max-w-6xl px-4 md:px-8">
          <span className="eyebrow text-white/70">Concerts · matchs · festivals</span>
          <h1 className="mt-3 max-w-[20ch] font-display text-[34px] font-extrabold leading-[1.05] tracking-[-0.02em] text-white md:text-[56px]">
            Tu veux aller à un évènement&nbsp;? On t&apos;organise le déplacement.
          </h1>

          <MissingFieldsNotice message={composing ? "" : missingPrompt.message} />
          <form
            id="search-card"
            onSubmit={(e) => {
              e.preventDefault();
              if (canCompose) onCompose();
              else missingPrompt.prompt();
            }}
            className="mt-8 grid gap-1 rounded-2xl bg-white p-2 shadow-[0_24px_48px_-16px_rgba(0,0,0,0.5)] md:grid-cols-[1fr_1.2fr_1fr_auto] md:items-center"
          >
            <SearchField
              id="departure"
              personal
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
              editable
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
              invalid={missingPrompt.highlighted.includes("departure")}
            />
            <SearchField
              divided
              id="venue"
              label={venueManual ? "Où a lieu ton événement ?" : "Pour quel événement ?"}
              icon={venueManual ? <IconPin size={18} /> : <IconTicket size={18} />}
              placeholder={venueManual ? "Adresse, salle ou ville" : "Artiste, salle, stade ou ville"}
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
              invalid={missingPrompt.highlighted.includes("venue")}
              onSuggestionsShown={(n) => captureEvent("venue_suggestions_shown", { results_count: n, manual: venueManual })}
              loading={venueSearching}
              error={venueError}
              emptyText={venueEmptyMessage(venueSearch, venueManual)}
              action={
                venueManual
                  ? { label: "Revenir à la recherche d'événement", onSelect: () => onVenueManual(false), always: true }
                  : { label: "Tu ne trouves pas ton événement ? Saisis son adresse", onSelect: () => onVenueManual(true) }
              }
            />
            <DatesField label={dateLabel} onOpen={onOpenDates} invalid={missingPrompt.highlighted.includes("dates")} />
            <ComposeButton canCompose={canCompose} composing={composing} />
          </form>
          {pickedIdea && venue?.name === pickedIdea && !composing && !missingPrompt.message && (
            <p role="status" className="mt-3 text-[14px] font-semibold text-white">
              {ideaPickedMessage(pickedIdea, Boolean(departure), Boolean(dateLabel))}
            </p>
          )}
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

      <section aria-labelledby="home-reasons" className="mx-auto max-w-6xl px-4 pt-12 md:px-8">
        <h2 id="home-reasons" className="eyebrow text-slate-500">
          Comment ça marche
        </h2>
        <ul className="mt-4 grid gap-6 md:grid-cols-3 md:gap-8">
          {REASONS.map((r) => (
            <li key={r.title} className="flex gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ember-soft text-ember" aria-hidden>
                <r.icon size={20} />
              </span>
              <span className="min-w-0">
                <b className="block text-[16px] text-ink">{r.title}</b>
                <span className="mt-1 block text-[14px] text-slate-500">{r.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <CityIdeas
        near={departure?.coords ?? null}
        initialIdeas={initialIdeas}
        onPick={(v, category) => {
          onPickVenue(v, "home_ideas", category);
          setPickedIdea(v.name);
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
