import type { Venue } from "@/src/types";

export const VENUE_SEARCH_MIN_CHARS = 2;
export const VENUE_SEARCH_DEBOUNCE_MS = 150;
const EMPTY_QUERY_MAX_CHARS = 60;

export const VENUE_EVENT_ERROR_MESSAGE =
  "La recherche d'événements a échoué. Vérifie ta connexion ou réessaie dans un instant.";
export const VENUE_ADDRESS_ERROR_MESSAGE =
  "La recherche d'adresses a échoué. Vérifie ta connexion ou réessaie dans un instant.";

export function venueErrorMessage(manual: boolean): string {
  return manual ? VENUE_ADDRESS_ERROR_MESSAGE : VENUE_EVENT_ERROR_MESSAGE;
}

export function venueEmptyMessage(query: string, manual: boolean): string {
  const trimmed = query.trim();
  const label = trimmed.length > EMPTY_QUERY_MAX_CHARS ? `${trimmed.slice(0, EMPTY_QUERY_MAX_CHARS)}…` : trimmed;
  if (manual) {
    return label
      ? `Aucune adresse trouvée pour « ${label} ». Essaie avec la ville ou le code postal.`
      : "Aucune adresse trouvée. Essaie avec la ville ou le code postal.";
  }
  return label
    ? `Aucun résultat pour « ${label} ». Essaie le nom de la salle (ex : Zénith, Accor Arena).`
    : "Aucun résultat. Essaie le nom de la salle (ex : Zénith, Accor Arena).";
}

export function isAbortError(err: unknown): boolean {
  return typeof err === "object" && err !== null && "name" in err && (err as { name: unknown }).name === "AbortError";
}

export interface SearchFieldViewStateInput {
  focus: boolean;
  selected: string | null;
  editable?: boolean;
  editing?: boolean;
  query: string;
  suggestionsCount: number;
  loading?: boolean;
  error?: string;
  emptyText?: string;
  hasAction?: boolean;
  actionAlways?: boolean;
}

export interface SearchFieldViewState {
  showValue: boolean;
  typed: boolean;
  showError: boolean;
  showEmpty: boolean;
  showAction: boolean;
  count: number;
  open: boolean;
}

export function resolveSearchFieldState(input: SearchFieldViewStateInput): SearchFieldViewState {
  const showValue = Boolean(input.selected) && !(Boolean(input.editable) && Boolean(input.editing));
  const typed = input.query.trim().length >= VENUE_SEARCH_MIN_CHARS;
  const loading = Boolean(input.loading);
  const showError = Boolean(input.error) && typed && !loading;
  const showEmpty = Boolean(input.emptyText) && typed && !loading && !showError && input.suggestionsCount === 0;
  const showAction = Boolean(input.hasAction) && (Boolean(input.actionAlways) || (typed && !loading));
  const count = input.suggestionsCount + (showAction ? 1 : 0);
  const open = input.focus && !showValue && (count > 0 || loading || showError || showEmpty);
  return { showValue, typed, showError, showEmpty, showAction, count, open };
}

export interface VenueSearchDeps {
  cachedEventSearch: (query: string) => Venue[] | undefined;
  cachedAddressSearch: (query: string) => Venue[] | undefined;
  searchEvents: (query: string, signal?: AbortSignal) => Promise<Venue[]>;
  searchAddresses: (query: string, signal?: AbortSignal) => Promise<Venue[]>;
  mergeSuggestions: (events: Venue[], addresses: Venue[], query: string) => Venue[];
  looksLikeAddress?: (query: string) => boolean;
}

export interface VenueSearchUpdate {
  events: Venue[];
  addresses: Venue[];
  results: Venue[];
  searching: boolean;
  error: string;
}

export interface VenueSearchParams {
  query: string;
  manual: boolean;
  signal: AbortSignal;
  isCurrent: () => boolean;
  deps: VenueSearchDeps;
  onUpdate: (update: VenueSearchUpdate) => void;
}

export async function runVenueSearch({
  query,
  manual,
  signal,
  isCurrent,
  deps,
  onUpdate,
}: VenueSearchParams): Promise<void> {
  const q = query.trim();
  const live = () => !signal.aborted && isCurrent();
  if (!live()) return;

  if (q.length < VENUE_SEARCH_MIN_CHARS) {
    onUpdate({ events: [], addresses: [], results: [], searching: false, error: "" });
    return;
  }

  const emit = (state: { events: Venue[]; addresses: Venue[]; searching: boolean; error: string }) => {
    if (!live()) return;
    const results = manual ? state.addresses : deps.mergeSuggestions(state.events, state.addresses, q);
    onUpdate({
      events: state.events,
      addresses: state.addresses,
      results,
      searching: state.searching,
      error: state.error,
    });
  };

  if (manual) {
    const cached = deps.cachedAddressSearch(q);
    if (cached !== undefined) {
      emit({ events: [], addresses: cached, searching: false, error: "" });
      return;
    }
    try {
      const addresses = await deps.searchAddresses(q, signal);
      emit({ events: [], addresses, searching: false, error: "" });
    } catch (err) {
      if (isAbortError(err) || !live()) return;
      emit({ events: [], addresses: [], searching: false, error: venueErrorMessage(true) });
    }
    return;
  }

  const cachedEvents = deps.cachedEventSearch(q);
  const cachedAddresses = deps.cachedAddressSearch(q);
  let events = cachedEvents ?? [];
  let addresses = cachedAddresses ?? [];
  let eventsDone = cachedEvents !== undefined;
  let addressesDone = cachedAddresses !== undefined;
  let eventsError = false;
  let addressesError = false;

  const currentError = () => {
    if (eventsError) return venueErrorMessage(false);
    if (eventsDone && addressesDone && events.length === 0 && addresses.length === 0 && addressesError && deps.looksLikeAddress?.(q)) {
      return venueErrorMessage(true);
    }
    return "";
  };

  const isStillSearching = () => {
    if (!eventsDone) return true;
    if (eventsError || events.length > 0) return false;
    return !addressesDone;
  };

  if (eventsDone && addressesDone) {
    emit({ events, addresses, searching: false, error: "" });
    return;
  }

  if (events.length > 0 || addresses.length > 0 || !isStillSearching()) {
    emit({ events, addresses, searching: isStillSearching(), error: currentError() });
  }

  const tasks: Promise<void>[] = [];

  if (!addressesDone) {
    tasks.push(
      deps
        .searchAddresses(q, signal)
        .then((r) => {
          addresses = r;
          addressesDone = true;
          emit({ events, addresses, searching: isStillSearching(), error: currentError() });
        })
        .catch((err) => {
          if (isAbortError(err) || !live()) return;
          addresses = [];
          addressesError = true;
          addressesDone = true;
          emit({ events, addresses, searching: isStillSearching(), error: currentError() });
        }),
    );
  }

  if (!eventsDone) {
    tasks.push(
      deps
        .searchEvents(q, signal)
        .then((r) => {
          events = r;
          eventsDone = true;
          emit({ events, addresses, searching: isStillSearching(), error: currentError() });
        })
        .catch((err) => {
          if (isAbortError(err) || !live()) return;
          events = [];
          eventsError = true;
          eventsDone = true;
          emit({ events, addresses, searching: isStillSearching(), error: currentError() });
        }),
    );
  }

  await Promise.all(tasks);
}
