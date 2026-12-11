import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { isWithinHorizon, MAX_DATE_HORIZON_DAYS } from "@/src/utils/event-dates";

vi.mock("server-only", () => ({}));

describe("isWithinHorizon", () => {
  const today = "2026-12-11";

  it("accepte une fenêtre entre la veille et l'horizon", () => {
    expect(isWithinHorizon({ from: "2026-12-10", to: "2026-12-11" }, today)).toBe(true);
    expect(isWithinHorizon({ from: "2027-01-09", to: "2027-01-10" }, today)).toBe(true);
  });

  it("refuse une fenêtre passée ou trop lointaine", () => {
    expect(isWithinHorizon({ from: "2026-12-09", to: "2026-12-10" }, today)).toBe(false);
    expect(isWithinHorizon({ from: "2010-01-01", to: "2010-01-02" }, today)).toBe(false);
    expect(isWithinHorizon({ from: "2028-06-01", to: "2028-06-02" }, today)).toBe(false);
    expect(MAX_DATE_HORIZON_DAYS).toBe(400);
  });
});

describe("GET /api/events/search hors horizon", () => {
  const searchEventIdeas = vi.fn();

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-11T10:00:00Z"));
    searchEventIdeas.mockReset();
    searchEventIdeas.mockResolvedValue([]);
    vi.doMock("@/src/services/event-search", () => ({
      searchEventIdeas,
      searchEventsAndVenues: vi.fn(async () => ({ venues: [], eventSource: null })),
      findEventCategory: () => undefined,
    }));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.doUnmock("@/src/services/event-search");
  });

  it("refuse une fenêtre dans le passé sans appeler de fournisseur", async () => {
    const { GET } = await import("@/src/app/api/events/search/route");
    const res = await GET(new NextRequest("http://localhost/api/events/search?cities=Paris&from=2010-01-01&to=2010-01-02"));
    expect(res.status).toBe(400);
    expect(searchEventIdeas).not.toHaveBeenCalled();
  });
});

describe("OpenData filtré par date", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T10:00:00Z"));
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ results: [] }) });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("écarte en amont les événements commencés bien avant la fenêtre", async () => {
    const { OpenDataEventAdapter } = await import("@/src/adapters/events/opendata.adapter");
    await new OpenDataEventAdapter().searchEvents({ query: "Paris", city: "Paris", from: "2026-12-12", to: "2026-12-13" });
    const where = new URL(String(fetchMock.mock.calls[0][0])).searchParams.get("where") ?? "";
    expect(where).toContain("firstdate_begin >= date'2026-11-11'");
    expect(where).toContain("lastdate_end < date'2027-01-14'");
  });
});

describe("période qui commence aujourd'hui", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-12T20:00:00Z"));
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const calledUrl = () => new URL(String(fetchMock.mock.calls[0][0]));

  it("OpenData ne garde que les événements pas encore terminés et demande plus de lignes", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ results: [] }) });
    const { OpenDataEventAdapter } = await import("@/src/adapters/events/opendata.adapter");
    await new OpenDataEventAdapter().searchEvents({ query: "Paris", city: "Paris", limit: 8, from: "2026-12-12", to: "2026-12-12" });
    const sp = calledUrl().searchParams;
    expect(sp.get("where")).toContain("lastdate_end >= now()");
    expect(sp.get("where")).not.toContain("lastdate_end >= date'2026-12-12'");
    expect(sp.get("limit")).toBe("40");
  });

  it("Ticketmaster part de maintenant pour ne pas lister les séances passées", async () => {
    vi.doMock("@/src/config", async (importOriginal) => {
      const actual = await importOriginal<typeof import("@/src/config")>();
      return {
        ...actual,
        eventsConfig: { ...actual.eventsConfig, ticketmaster: { ...actual.eventsConfig.ticketmaster, apiKey: "test-key" } },
      };
    });
    vi.resetModules();
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) });
    const { TicketmasterEventAdapter } = await import("@/src/adapters/events/ticketmaster.adapter");
    await new TicketmasterEventAdapter().searchEvents({ query: "Paris", city: "Paris", from: "2026-12-12", to: "2026-12-13" });
    expect(calledUrl().searchParams.get("startDateTime")).toBe("2026-12-12T20:00:00Z");
    vi.doUnmock("@/src/config");
  });
});
