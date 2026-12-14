import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Venue } from "@/src/types";
import { cachedVenueRequest, createSuggestionsShownTracker, reportVenueSearch, settleVenueRequest, venueFieldFocused } from "./venue-search-analytics";

const venue = (id: string): Venue => ({ id, name: `Salle ${id}`, address: "1 rue de Paris", coords: { lat: 48.85, lng: 2.35 }, city: "Paris" });

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function report(overrides: Partial<Parameters<typeof reportVenueSearch>[0]> = {}) {
  const capture = vi.fn();
  const controller = new AbortController();
  const run = reportVenueSearch({
    query: "  Metallica ",
    manual: false,
    signal: controller.signal,
    startedAt: 1000,
    events: cachedVenueRequest([venue("tm-1"), venue("tm-2")]),
    addresses: cachedVenueRequest([venue("addr-1")]),
    count: (e, a) => e.length + a.length,
    now: () => 1234.6,
    isFieldFocused: () => true,
    capture,
    ...overrides,
  });
  return { capture, controller, run };
}

describe("settleVenueRequest", () => {
  it("passes the venues through on success", async () => {
    const signal = new AbortController().signal;
    await expect(settleVenueRequest(Promise.resolve([venue("tm-1")]), signal)).resolves.toEqual({ venues: [venue("tm-1")], failed: false });
  });

  it("flags a failure as an error with no venues", async () => {
    const signal = new AbortController().signal;
    await expect(settleVenueRequest(Promise.reject(new Error("500")), signal)).resolves.toEqual({ venues: [], failed: true });
  });

  it("does not count a cancelled request as an error", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(settleVenueRequest(Promise.reject(new DOMException("aborted", "AbortError")), controller.signal)).resolves.toEqual({ venues: [], failed: false });
  });
});

describe("reportVenueSearch", () => {
  it("sends venue_search with the query length, never the query", async () => {
    const { capture, run } = report();
    await run;
    expect(capture).toHaveBeenCalledOnce();
    expect(capture).toHaveBeenCalledWith("venue_search", {
      query_length: 9,
      results_count: 3,
      had_error: false,
      duration_ms: 235,
      manual: false,
      field_focused: true,
    });
    expect(JSON.stringify(capture.mock.calls)).not.toContain("Metallica");
  });

  it("reports zero results", async () => {
    const { capture, run } = report({ events: cachedVenueRequest([]), addresses: cachedVenueRequest(undefined) });
    await run;
    expect(capture.mock.calls[0][1]).toMatchObject({ results_count: 0, had_error: false });
  });

  it("reports an API error", async () => {
    const signal = new AbortController().signal;
    const { capture, run } = report({ events: settleVenueRequest(Promise.reject(new Error("502")), signal) });
    await run;
    expect(capture.mock.calls[0][1]).toMatchObject({ results_count: 1, had_error: true });
  });

  it("reports a response received after the user left the field", async () => {
    const { capture, run } = report({ isFieldFocused: () => false });
    await run;
    expect(capture.mock.calls[0][1]).toMatchObject({ field_focused: false });
  });

  it("flags address searches from the manual mode", async () => {
    const { capture, run } = report({ manual: true, count: (_, a) => a.length });
    await run;
    expect(capture.mock.calls[0][1]).toMatchObject({ manual: true, results_count: 1 });
  });

  it("waits for every request before sending", async () => {
    const events = deferred<Venue[]>();
    const signal = new AbortController().signal;
    const { capture, run } = report({ events: settleVenueRequest(events.promise, signal) });
    await Promise.resolve();
    expect(capture).not.toHaveBeenCalled();
    events.resolve([venue("tm-1")]);
    await run;
    expect(capture).toHaveBeenCalledOnce();
  });

  it("sends nothing for a stale search cancelled before its answer", async () => {
    const events = deferred<Venue[]>();
    const controller = new AbortController();
    const capture = vi.fn();
    const run = reportVenueSearch({
      query: "metal",
      manual: false,
      signal: controller.signal,
      startedAt: 0,
      events: settleVenueRequest(events.promise, controller.signal),
      addresses: cachedVenueRequest([]),
      count: () => 0,
      now: () => 10,
      isFieldFocused: () => true,
      capture,
    });
    controller.abort();
    events.reject(new DOMException("aborted", "AbortError"));
    await run;
    expect(capture).not.toHaveBeenCalled();
  });

  it("sends nothing when a late answer arrives after cancellation", async () => {
    const events = deferred<Venue[]>();
    const controller = new AbortController();
    const capture = vi.fn();
    const run = reportVenueSearch({
      query: "metal",
      manual: false,
      signal: controller.signal,
      startedAt: 0,
      events: settleVenueRequest(events.promise, controller.signal),
      addresses: cachedVenueRequest([]),
      count: () => 1,
      now: () => 10,
      isFieldFocused: () => true,
      capture,
    });
    controller.abort();
    events.resolve([venue("tm-1")]);
    await run;
    expect(capture).not.toHaveBeenCalled();
  });
});

describe("venueFieldFocused", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is false outside the browser", () => {
    expect(venueFieldFocused()).toBe(false);
  });

  it("checks the focused element id", () => {
    vi.stubGlobal("document", { activeElement: { id: "venue" } });
    expect(venueFieldFocused()).toBe(true);
    vi.stubGlobal("document", { activeElement: { id: "departure" } });
    expect(venueFieldFocused()).toBe(false);
  });
});

describe("createSuggestionsShownTracker", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("emits once the list has stayed visible for the delay", () => {
    const emit = vi.fn();
    const tracker = createSuggestionsShownTracker(emit, 300);
    tracker.update(true, "a|b", 2);
    vi.advanceTimersByTime(299);
    expect(emit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(emit).toHaveBeenCalledExactlyOnceWith(2);
  });

  it("does not emit again on re-renders with the same suggestions", () => {
    const emit = vi.fn();
    const tracker = createSuggestionsShownTracker(emit, 300);
    tracker.update(true, "a|b", 2);
    vi.advanceTimersByTime(300);
    tracker.update(true, "a|b", 2);
    tracker.update(false, "a|b", 2);
    tracker.update(true, "a|b", 2);
    vi.advanceTimersByTime(1000);
    expect(emit).toHaveBeenCalledOnce();
  });

  it("ignores sets replaced before the delay, like partial results or keystrokes", () => {
    const emit = vi.fn();
    const tracker = createSuggestionsShownTracker(emit, 300);
    tracker.update(true, "addr", 1);
    vi.advanceTimersByTime(100);
    tracker.update(true, "addr|tm", 2);
    vi.advanceTimersByTime(300);
    expect(emit).toHaveBeenCalledExactlyOnceWith(2);
  });

  it("emits again for a new set of suggestions", () => {
    const emit = vi.fn();
    const tracker = createSuggestionsShownTracker(emit, 300);
    tracker.update(true, "a", 1);
    vi.advanceTimersByTime(300);
    tracker.update(true, "b|c", 2);
    vi.advanceTimersByTime(300);
    expect(emit.mock.calls).toEqual([[1], [2]]);
  });

  it("does not emit while hidden, loading or empty", () => {
    const emit = vi.fn();
    const tracker = createSuggestionsShownTracker(emit, 300);
    tracker.update(false, "a", 1);
    tracker.update(true, "", 0);
    vi.advanceTimersByTime(1000);
    expect(emit).not.toHaveBeenCalled();
  });

  it("cancels when the list closes before the delay", () => {
    const emit = vi.fn();
    const tracker = createSuggestionsShownTracker(emit, 300);
    tracker.update(true, "a", 1);
    vi.advanceTimersByTime(100);
    tracker.update(false, "a", 1);
    vi.advanceTimersByTime(1000);
    expect(emit).not.toHaveBeenCalled();
  });

  it("commits a pending emission when a suggestion is picked or the field is left quickly", () => {
    const emit = vi.fn();
    const tracker = createSuggestionsShownTracker(emit, 300);
    tracker.update(true, "a", 1);
    tracker.commit("a", 1);
    expect(emit).toHaveBeenCalledExactlyOnceWith(1);
    vi.advanceTimersByTime(1000);
    tracker.commit("a", 1);
    expect(emit).toHaveBeenCalledOnce();
  });

  it("commits the set on screen while loading, e.g. addresses picked before events arrive", () => {
    const emit = vi.fn();
    const tracker = createSuggestionsShownTracker(emit, 300);
    tracker.update(false, "addr", 1);
    tracker.commit("addr", 1);
    expect(emit).toHaveBeenCalledExactlyOnceWith(1);
  });

  it("does not commit an empty list", () => {
    const emit = vi.fn();
    const tracker = createSuggestionsShownTracker(emit, 300);
    tracker.commit("", 0);
    expect(emit).not.toHaveBeenCalled();
  });

  it("emits the same set again after the list was emptied (pick, clear, mode switch)", () => {
    const emit = vi.fn();
    const tracker = createSuggestionsShownTracker(emit, 300);
    tracker.update(true, "a|b", 2);
    vi.advanceTimersByTime(300);
    tracker.update(false, "", 0);
    tracker.update(true, "a|b", 2);
    vi.advanceTimersByTime(300);
    expect(emit.mock.calls).toEqual([[2], [2]]);
  });

  it("keeps deduplicating while the list is only hidden (blur, loading)", () => {
    const emit = vi.fn();
    const tracker = createSuggestionsShownTracker(emit, 300);
    tracker.update(true, "a|b", 2);
    vi.advanceTimersByTime(300);
    tracker.update(false, "a|b", 2);
    tracker.commit("a|b", 2);
    tracker.update(true, "a|b", 2);
    vi.advanceTimersByTime(300);
    expect(emit).toHaveBeenCalledOnce();
  });

  it("drops the pending emission on dispose", () => {
    const emit = vi.fn();
    const tracker = createSuggestionsShownTracker(emit, 300);
    tracker.update(true, "a", 1);
    tracker.dispose();
    vi.advanceTimersByTime(1000);
    expect(emit).not.toHaveBeenCalled();
  });
});
