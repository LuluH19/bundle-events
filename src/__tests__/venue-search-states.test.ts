import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Venue } from "@/src/types";
import { withTimeoutSignal } from "@/src/utils/abort";
import { mergeVenueSuggestions } from "@/src/utils/venue-suggestions";
import {
  resolveSearchFieldState,
  runVenueSearch,
  VENUE_ADDRESS_ERROR_MESSAGE,
  VENUE_EVENT_ERROR_MESSAGE,
  venueEmptyMessage,
  venueErrorMessage,
  type VenueSearchDeps,
  type VenueSearchUpdate,
} from "@/src/utils/venue-search";

const venue = (id: string, name: string, lat = 48.84, lng = 2.38): Venue => ({
  id,
  name,
  address: `${name}, Paris`,
  coords: { lat, lng },
  city: "Paris",
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function hangingFetch(_url: string, init?: RequestInit): Promise<Response> {
  return new Promise((_resolve, reject) => {
    const signal = init?.signal;
    if (!signal) return;
    if (signal.aborted) return reject(signal.reason);
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
}

describe("venue search copy helpers (issue #189)", () => {
  it("builds a helpful empty message citing the query and venue examples", () => {
    const msg = venueEmptyMessage("Orelsan", false);
    expect(msg).toContain("Aucun résultat");
    expect(msg).toContain("Orelsan");
    expect(msg).toContain("Zénith");
    expect(msg).toContain("Accor Arena");
    expect(msg).not.toBe(venueErrorMessage(false));
  });

  it("builds a distinct empty message for manual address mode", () => {
    const msg = venueEmptyMessage("12 impasse inconnue", true);
    expect(msg).toContain("Aucune adresse trouvée");
    expect(msg).toContain("12 impasse inconnue");
    expect(msg).not.toBe(venueErrorMessage(true));
  });

  it("truncates overly long queries in the empty message", () => {
    const longQuery = "a".repeat(80);
    const msg = venueEmptyMessage(longQuery, false);
    expect(msg).toContain(`${"a".repeat(60)}…`);
    expect(msg).not.toContain(longQuery);
  });

  it("returns distinct error messages for event vs manual address mode", () => {
    expect(venueErrorMessage(false)).toBe(VENUE_EVENT_ERROR_MESSAGE);
    expect(venueErrorMessage(true)).toBe(VENUE_ADDRESS_ERROR_MESSAGE);
    expect(venueErrorMessage(false)).not.toBe(venueErrorMessage(true));
  });
});

describe("withTimeoutSignal (Safari/iOS fallback & timeout)", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("aborts on caller abort and on timeout with AbortSignal.any", () => {
    vi.useFakeTimers();
    const caller = new AbortController();
    const { signal, cleanup } = withTimeoutSignal(caller.signal, 500);
    expect(signal.aborted).toBe(false);
    caller.abort(new DOMException("Aborted", "AbortError"));
    expect(signal.aborted).toBe(true);
    cleanup();
  });

  it("falls back cleanly when AbortSignal.any is unavailable (Safari < 17.4)", () => {
    vi.useFakeTimers();
    const originalAny = AbortSignal.any;
    Object.defineProperty(AbortSignal, "any", { value: undefined, configurable: true });
    try {
      const caller1 = new AbortController();
      const first = withTimeoutSignal(caller1.signal, 200);
      expect(first.signal.aborted).toBe(false);
      vi.advanceTimersByTime(200);
      expect(first.signal.aborted).toBe(true);
      expect((first.signal.reason as { name?: string })?.name).toBe("TimeoutError");
      first.cleanup();

      const caller2 = new AbortController();
      const second = withTimeoutSignal(caller2.signal, 200);
      caller2.abort(new DOMException("Aborted", "AbortError"));
      expect(second.signal.aborted).toBe(true);
      expect((second.signal.reason as { name?: string })?.name).toBe("AbortError");
      second.cleanup();
    } finally {
      Object.defineProperty(AbortSignal, "any", { value: originalAny, configurable: true });
    }
  });
});

describe("resolveSearchFieldState (issue #189)", () => {
  it("opens on loading when focused and typed even with no suggestions and no action", () => {
    const state = resolveSearchFieldState({
      focus: true,
      selected: null,
      query: "Or",
      suggestionsCount: 0,
      loading: true,
      emptyText: venueEmptyMessage("Or", false),
      error: VENUE_EVENT_ERROR_MESSAGE,
    });
    expect(state.open).toBe(true);
    expect(state.showEmpty).toBe(false);
    expect(state.showError).toBe(false);
  });

  it("opens on empty results when focused and typed even without an action", () => {
    const state = resolveSearchFieldState({
      focus: true,
      selected: null,
      query: "Orelsan",
      suggestionsCount: 0,
      loading: false,
      emptyText: venueEmptyMessage("Orelsan", false),
      error: "",
      hasAction: false,
    });
    expect(state.open).toBe(true);
    expect(state.showEmpty).toBe(true);
    expect(state.showError).toBe(false);
  });

  it("opens on error and hides emptyText so error and empty states stay strictly distinct", () => {
    const state = resolveSearchFieldState({
      focus: true,
      selected: null,
      query: "Orelsan",
      suggestionsCount: 0,
      loading: false,
      emptyText: venueEmptyMessage("Orelsan", false),
      error: VENUE_EVENT_ERROR_MESSAGE,
      hasAction: false,
    });
    expect(state.open).toBe(true);
    expect(state.showError).toBe(true);
    expect(state.showEmpty).toBe(false);
  });

  it("keeps the error visible even if address suggestions are present", () => {
    const state = resolveSearchFieldState({
      focus: true,
      selected: null,
      query: "Paris",
      suggestionsCount: 2,
      loading: false,
      emptyText: venueEmptyMessage("Paris", false),
      error: VENUE_EVENT_ERROR_MESSAGE,
      hasAction: true,
    });
    expect(state.open).toBe(true);
    expect(state.showError).toBe(true);
    expect(state.showEmpty).toBe(false);
    expect(state.count).toBe(3);
  });

  it("keeps departure field behavior intact (opens on focus with position option even when query is empty)", () => {
    const state = resolveSearchFieldState({
      focus: true,
      selected: null,
      query: "",
      suggestionsCount: 1,
    });
    expect(state.open).toBe(true);
    expect(state.showError).toBe(false);
    expect(state.showEmpty).toBe(false);
    expect(state.count).toBe(1);

    const editableSelected = resolveSearchFieldState({
      focus: true,
      selected: "Lyon",
      editable: true,
      editing: false,
      query: "Lyon",
      suggestionsCount: 1,
    });
    expect(editableSelected.showValue).toBe(true);
    expect(editableSelected.open).toBe(false);

    const editableEditing = resolveSearchFieldState({
      focus: true,
      selected: "Lyon",
      editable: true,
      editing: true,
      query: "Lyon",
      suggestionsCount: 1,
    });
    expect(editableEditing.showValue).toBe(false);
    expect(editableEditing.open).toBe(true);
  });

  it("keeps manual mode action visible on focus even before 2 characters are typed", () => {
    const state = resolveSearchFieldState({
      focus: true,
      selected: null,
      query: "",
      suggestionsCount: 0,
      hasAction: true,
      actionAlways: true,
      emptyText: venueEmptyMessage("", true),
    });
    expect(state.open).toBe(true);
    expect(state.showAction).toBe(true);
    expect(state.showEmpty).toBe(false);
    expect(state.showError).toBe(false);
  });
});

describe("runVenueSearch states & anti-stale protection (issue #189)", () => {
  function makeDeps(overrides: Partial<VenueSearchDeps> = {}): VenueSearchDeps {
    return {
      cachedEventSearch: () => undefined,
      cachedAddressSearch: () => undefined,
      searchEvents: async () => [],
      searchAddresses: async () => [],
      mergeSuggestions: mergeVenueSuggestions,
      ...overrides,
    };
  }

  it("stays loading until events and addresses finish, then resolves to empty without error", async () => {
    const eventsDef = deferred<Venue[]>();
    const addrDef = deferred<Venue[]>();
    const updates: VenueSearchUpdate[] = [];
    const controller = new AbortController();

    const run = runVenueSearch({
      query: "Orelsan",
      manual: false,
      signal: controller.signal,
      isCurrent: () => true,
      deps: makeDeps({
        searchEvents: () => eventsDef.promise,
        searchAddresses: () => addrDef.promise,
      }),
      onUpdate: (u) => updates.push(u),
    });

    addrDef.resolve([]);
    await Promise.resolve();
    await Promise.resolve();
    expect(updates.at(-1)).toMatchObject({ results: [], searching: true, error: "" });

    eventsDef.resolve([]);
    await run;
    expect(updates.at(-1)).toEqual({ events: [], addresses: [], results: [], searching: false, error: "" });
  });

  it("surfaces a distinct error on event HTTP/network failure instead of swallowing it as []", async () => {
    const updates: VenueSearchUpdate[] = [];
    const controller = new AbortController();

    await runVenueSearch({
      query: "Orelsan",
      manual: false,
      signal: controller.signal,
      isCurrent: () => true,
      deps: makeDeps({
        searchEvents: async () => {
          throw new Error("Event search failed: 500");
        },
        searchAddresses: async () => [],
      }),
      onUpdate: (u) => updates.push(u),
    });

    expect(updates.at(-1)).toEqual({
      events: [],
      addresses: [],
      results: [],
      searching: false,
      error: VENUE_EVENT_ERROR_MESSAGE,
    });
  });

  it("keeps the event error visible when searchAddresses returns addresses after searchEvents failed", async () => {
    const eventsDef = deferred<Venue[]>();
    const addrDef = deferred<Venue[]>();
    const paris = venue("addr-48.85,2.35", "Paris");
    const updates: VenueSearchUpdate[] = [];
    const controller = new AbortController();

    const run = runVenueSearch({
      query: "Paris",
      manual: false,
      signal: controller.signal,
      isCurrent: () => true,
      deps: makeDeps({
        searchEvents: () => eventsDef.promise,
        searchAddresses: () => addrDef.promise,
      }),
      onUpdate: (u) => updates.push(u),
    });

    eventsDef.reject(new TypeError("Failed to fetch"));
    await Promise.resolve();
    await Promise.resolve();
    expect(updates.at(-1)).toMatchObject({ searching: false, error: VENUE_EVENT_ERROR_MESSAGE });

    addrDef.resolve([paris]);
    await run;
    expect(updates.at(-1)).toMatchObject({
      results: [paris],
      searching: false,
      error: VENUE_EVENT_ERROR_MESSAGE,
    });
  });

  it("handles manual address mode: skips searchEvents and reports address errors distinctly", async () => {
    const searchEvents = vi.fn(async () => [venue("ev-1", "Concert")]);
    const updates: VenueSearchUpdate[] = [];
    const controller = new AbortController();

    await runVenueSearch({
      query: "12 rue de Rivoli",
      manual: true,
      signal: controller.signal,
      isCurrent: () => true,
      deps: makeDeps({
        searchEvents,
        searchAddresses: async () => {
          throw new Error("Géoplateforme error: 503");
        },
      }),
      onUpdate: (u) => updates.push(u),
    });

    expect(searchEvents).not.toHaveBeenCalled();
    expect(updates.at(-1)).toEqual({
      events: [],
      addresses: [],
      results: [],
      searching: false,
      error: VENUE_ADDRESS_ERROR_MESSAGE,
    });
  });

  it("strictly ignores late out-of-order responses and late errors from a superseded query", async () => {
    let activeRequestId = 0;
    const accor = venue("poi-accor", "Accor Arena");

    const req1Events = deferred<Venue[]>();
    const req1Addrs = deferred<Venue[]>();
    const req2Events = deferred<Venue[]>();
    const req2Addrs = deferred<Venue[]>();

    let state: VenueSearchUpdate = { events: [], addresses: [], results: [], searching: true, error: "" };

    // Request 1: "Accor"
    const reqId1 = ++activeRequestId;
    const ctrl1 = new AbortController();
    const run1 = runVenueSearch({
      query: "Accor",
      manual: false,
      signal: ctrl1.signal,
      isCurrent: () => activeRequestId === reqId1,
      deps: makeDeps({
        searchEvents: () => req1Events.promise,
        searchAddresses: () => req1Addrs.promise,
      }),
      onUpdate: (u) => {
        state = u;
      },
    });

    // User changes query to "Orelsan": abort req1, bump id, clear stale results
    ctrl1.abort();
    const reqId2 = ++activeRequestId;
    state = { events: [], addresses: [], results: [], searching: true, error: "" };
    const ctrl2 = new AbortController();
    const run2 = runVenueSearch({
      query: "Orelsan",
      manual: false,
      signal: ctrl2.signal,
      isCurrent: () => activeRequestId === reqId2,
      deps: makeDeps({
        searchEvents: () => req2Events.promise,
        searchAddresses: () => req2Addrs.promise,
      }),
      onUpdate: (u) => {
        state = u;
      },
    });

    // Request 2 finishes quickly with 0 results
    req2Events.resolve([]);
    req2Addrs.resolve([]);
    await run2;
    expect(state).toEqual({ events: [], addresses: [], results: [], searching: false, error: "" });

    // Request 1 resolves/rejects late (even ignoring AbortSignal): must NEVER overwrite request 2
    req1Events.resolve([accor]);
    req1Addrs.reject(new Error("late failure"));
    await run1;
    expect(state).toEqual({ events: [], addresses: [], results: [], searching: false, error: "" });
  });

  it("ignores late responses when only request ID changed even if signal was not aborted", async () => {
    let activeRequestId = 1;
    const accor = venue("poi-accor", "Accor Arena");
    const slowEvents = deferred<Venue[]>();
    const updates: VenueSearchUpdate[] = [];
    const ctrl = new AbortController();

    const run = runVenueSearch({
      query: "Accor",
      manual: false,
      signal: ctrl.signal,
      isCurrent: () => activeRequestId === 1,
      deps: makeDeps({
        searchEvents: () => slowEvents.promise,
        searchAddresses: async () => [],
      }),
      onUpdate: (u) => updates.push(u),
    });

    // Supersede request via requestId only (e.g. user cleared or switched mode)
    activeRequestId = 2;
    slowEvents.resolve([accor]);
    await run;

    expect(updates).toHaveLength(0);
  });

  it("ignores rejections when the caller's signal is aborted", async () => {
    const updates: VenueSearchUpdate[] = [];
    const controller = new AbortController();

    await runVenueSearch({
      query: "Orelsan",
      manual: false,
      signal: controller.signal,
      isCurrent: () => true,
      deps: makeDeps({
        searchEvents: async () => {
          controller.abort();
          throw new DOMException("Aborted", "AbortError");
        },
        searchAddresses: async () => {
          throw new DOMException("Aborted", "AbortError");
        },
      }),
      onUpdate: (u) => updates.push(u),
    });

    expect(updates).toHaveLength(0);
  });

  it("settles searching: false with an error if a provider throws AbortError while caller signal is still live", async () => {
    const controller = new AbortController();
    const normalUpdates: VenueSearchUpdate[] = [];

    await runVenueSearch({
      query: "Orelsan",
      manual: false,
      signal: controller.signal,
      isCurrent: () => true,
      deps: makeDeps({
        cachedEventSearch: () => [],
        searchAddresses: async () => {
          throw new DOMException("Internal provider abort", "AbortError");
        },
      }),
      onUpdate: (u) => normalUpdates.push(u),
    });

    expect(normalUpdates.at(-1)).toEqual({
      events: [],
      addresses: [],
      results: [],
      searching: false,
      error: VENUE_ADDRESS_ERROR_MESSAGE,
    });

    const manualUpdates: VenueSearchUpdate[] = [];
    await runVenueSearch({
      query: "Bercy",
      manual: true,
      signal: controller.signal,
      isCurrent: () => true,
      deps: makeDeps({
        searchAddresses: async () => {
          throw new DOMException("Internal provider abort", "AbortError");
        },
      }),
      onUpdate: (u) => manualUpdates.push(u),
    });

    expect(manualUpdates.at(-1)).toEqual({
      events: [],
      addresses: [],
      results: [],
      searching: false,
      error: VENUE_ADDRESS_ERROR_MESSAGE,
    });
  });

  it("emits empty results immediately when both caches hit with [] so stale results are replaced", async () => {
    const searchEvents = vi.fn(async () => [venue("ev-1", "Should not run")]);
    const searchAddresses = vi.fn(async () => [venue("addr-1", "Should not run")]);
    const updates: VenueSearchUpdate[] = [];
    const controller = new AbortController();

    await runVenueSearch({
      query: "Orelsan",
      manual: false,
      signal: controller.signal,
      isCurrent: () => true,
      deps: makeDeps({
        cachedEventSearch: () => [],
        cachedAddressSearch: () => [],
        searchEvents,
        searchAddresses,
      }),
      onUpdate: (u) => updates.push(u),
    });

    expect(searchEvents).not.toHaveBeenCalled();
    expect(searchAddresses).not.toHaveBeenCalled();
    expect(updates).toEqual([{ events: [], addresses: [], results: [], searching: false, error: "" }]);
  });

  it("reports address error when events are empty and all geocoders fail, even for non-address queries", async () => {
    const updates: VenueSearchUpdate[] = [];
    const controller = new AbortController();

    await runVenueSearch({
      query: "Bercy",
      manual: false,
      signal: controller.signal,
      isCurrent: () => true,
      deps: makeDeps({
        searchEvents: async () => [],
        searchAddresses: async () => {
          throw new Error("geocoding down");
        },
      }),
      onUpdate: (u) => updates.push(u),
    });

    expect(updates.at(-1)).toMatchObject({
      results: [],
      searching: false,
      error: VENUE_ADDRESS_ERROR_MESSAGE,
    });
  });
});

describe("searchEvents & searchAddresses error, timeout and abort propagation (issue #189)", () => {
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();

  beforeEach(() => {
    vi.resetModules();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("does not cache HTTP 500 in searchEvents so a retry hits the network again", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response("boom", { status: 500 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ venues: [] }), { status: 200 }));

    const { cachedEventSearch, searchEvents } = await import("@/src/services/events");
    await expect(searchEvents("Orelsan")).rejects.toThrow("Event search failed: 500");
    expect(cachedEventSearch("Orelsan")).toBeUndefined();

    await expect(searchEvents("Orelsan")).resolves.toEqual([]);
    expect(cachedEventSearch("Orelsan")).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("bounds hanging searchEvents and fallback geocoders with a client timeout", async () => {
    vi.spyOn(AbortSignal, "timeout").mockImplementation(() =>
      AbortSignal.abort(new DOMException("The operation was aborted due to timeout", "TimeoutError")),
    );
    fetchMock.mockImplementation(hangingFetch);

    const { searchEvents, searchAddresses } = await import("@/src/services/events");
    await expect(searchEvents("Orelsan")).rejects.toMatchObject({ name: "TimeoutError" });
    await expect(searchAddresses("Orelsan")).rejects.toMatchObject({ name: "TimeoutError" });
  });

  it("falls through to the next geocoder if one rejects with a non-caller AbortError", async () => {
    fetchMock.mockImplementation(async (url) => {
      if (String(url).includes("data.geopf.fr")) {
        throw new DOMException("Provider aborted", "AbortError");
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });

    const { searchAddresses } = await import("@/src/services/events");
    await expect(searchAddresses("Orelsan", new AbortController().signal)).resolves.toEqual([]);
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("throws from searchAddresses when all geocoding providers fail, without caching []", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

    const { cachedAddressSearch, searchAddresses } = await import("@/src/services/events");
    await expect(searchAddresses("12 rue de Rivoli")).rejects.toThrow("Failed to fetch");
    expect(cachedAddressSearch("12 rue de Rivoli")).toBeUndefined();
  });

  it("returns [] without throwing from searchAddresses when one provider fails and another returns empty 200", async () => {
    fetchMock.mockImplementation(async (url) => {
      if (String(url).includes("data.geopf.fr")) return new Response("err", { status: 503 });
      return new Response(JSON.stringify([]), { status: 200 });
    });

    const { cachedAddressSearch, searchAddresses } = await import("@/src/services/events");
    await expect(searchAddresses("Orelsan")).resolves.toEqual([]);
    expect(cachedAddressSearch("Orelsan")).toEqual([]);
  });

  it("stops fallback immediately when searchAddresses is aborted", async () => {
    const controller = new AbortController();
    fetchMock.mockImplementationOnce(async (_url, init) => {
      controller.abort();
      throw init?.signal?.reason ?? new DOMException("Aborted", "AbortError");
    });

    const { cachedAddressSearch, searchAddresses } = await import("@/src/services/events");
    await expect(searchAddresses("Accor Arena", controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(cachedAddressSearch("Accor Arena")).toBeUndefined();
  });
});
