import type { Venue } from "@/src/types";

export const VENUE_FIELD_ID = "venue";
export const SUGGESTIONS_SHOWN_DELAY_MS = 300;

export interface VenueRequestResult {
  venues: Venue[];
  failed: boolean;
}

type Capture = (event: string, properties: Record<string, unknown>) => void;

/** Never rejects: a failure yields no venues, and counts as an error unless the search was cancelled. */
export function settleVenueRequest(request: Promise<Venue[]>, signal: AbortSignal): Promise<VenueRequestResult> {
  return request.then(
    (venues) => ({ venues, failed: false }),
    () => ({ venues: [], failed: !signal.aborted }),
  );
}

export function cachedVenueRequest(venues: Venue[] | undefined): Promise<VenueRequestResult> {
  return Promise.resolve({ venues: venues ?? [], failed: false });
}

export function venueFieldFocused(): boolean {
  return typeof document !== "undefined" && document.activeElement?.id === VENUE_FIELD_ID;
}

interface VenueSearchReport {
  query: string;
  manual: boolean;
  signal: AbortSignal;
  startedAt: number;
  events: Promise<VenueRequestResult>;
  addresses: Promise<VenueRequestResult>;
  /** Number of suggestions the field shows once both requests have settled. */
  count: (events: Venue[], addresses: Venue[]) => number;
  now: () => number;
  isFieldFocused: () => boolean;
  capture: Capture;
}

/**
 * Sends `venue_search` once both requests of a search have settled, unless the
 * search was cancelled (new query, mode switch, pick, unmount). The typed text
 * itself is never sent, only its length.
 */
export async function reportVenueSearch(report: VenueSearchReport): Promise<void> {
  const [events, addresses] = await Promise.all([report.events, report.addresses]);
  if (report.signal.aborted) return;
  report.capture("venue_search", {
    query_length: report.query.trim().length,
    results_count: report.count(events.venues, addresses.venues),
    had_error: events.failed || addresses.failed,
    duration_ms: Math.max(0, Math.round(report.now() - report.startedAt)),
    manual: report.manual,
    field_focused: report.isFieldFocused(),
  });
}

export interface SuggestionsShownTracker {
  /** Call on every change of the list; `signature` identifies the set of suggestions. */
  update: (visible: boolean, signature: string, count: number) => void;
  /**
   * Emits now for the set on screen, even while loading, unless it was already
   * sent. Call it right before a suggestion is picked and when the field loses focus.
   */
  commit: (signature: string, count: number) => void;
  dispose: () => void;
}

/**
 * Emits once per set of suggestions that stays visible for `delayMs`, so
 * keystrokes, loading states and partial results do not each send an event.
 * Showing the same set again (blur then refocus) does not emit twice; an empty
 * list (pick, clear, mode switch, short query) starts over.
 */
export function createSuggestionsShownTracker(emit: (count: number) => void, delayMs = SUGGESTIONS_SHOWN_DELAY_MS): SuggestionsShownTracker {
  let last: string | null = null;
  let pending: string | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    pending = null;
  };

  const commit = (signature: string, count: number) => {
    cancel();
    if (count === 0 || signature === last) return;
    last = signature;
    emit(count);
  };

  return {
    update(visible, signature, count) {
      if (count === 0) last = null;
      if (!visible || count === 0 || signature === last) {
        cancel();
        return;
      }
      if (pending === signature) return;
      cancel();
      pending = signature;
      timer = setTimeout(() => commit(signature, count), delayMs);
    },
    commit,
    dispose: cancel,
  };
}
