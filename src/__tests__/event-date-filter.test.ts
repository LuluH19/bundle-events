import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { eventDateWindow, isInDateWindow, parseDateWindow, MAX_DATE_WINDOW_DAYS } from "@/src/utils/event-dates";

vi.mock("server-only", () => ({}));

vi.mock("@/src/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/src/config")>();
  return {
    ...actual,
    eventsConfig: { ...actual.eventsConfig, ticketmaster: { ...actual.eventsConfig.ticketmaster, apiKey: "test-key" } },
  };
});

describe("eventDateWindow", () => {
  const FRIDAY = "2026-12-11";

  it("ne filtre rien pour toutes les dates", () => {
    expect(eventDateWindow("all", FRIDAY)).toBeNull();
  });

  it("donne aujourd'hui", () => {
    expect(eventDateWindow("today", FRIDAY)).toEqual({ from: "2026-12-11", to: "2026-12-11" });
  });

  it("donne le samedi et le dimanche qui viennent pour ce week-end", () => {
    expect(eventDateWindow("weekend", FRIDAY)).toEqual({ from: "2026-12-12", to: "2026-12-13" });
    expect(eventDateWindow("weekend", "2026-12-12")).toEqual({ from: "2026-12-12", to: "2026-12-13" });
    expect(eventDateWindow("weekend", "2026-12-13")).toEqual({ from: "2026-12-13", to: "2026-12-13" });
    expect(eventDateWindow("weekend", "2026-12-14")).toEqual({ from: "2026-12-19", to: "2026-12-20" });
  });

  it("va d'aujourd'hui à dimanche pour cette semaine", () => {
    expect(eventDateWindow("week", FRIDAY)).toEqual({ from: "2026-12-11", to: "2026-12-13" });
    expect(eventDateWindow("week", "2026-12-14")).toEqual({ from: "2026-12-14", to: "2026-12-20" });
    expect(eventDateWindow("week", "2026-12-13")).toEqual({ from: "2026-12-13", to: "2026-12-13" });
  });

  it("va d'aujourd'hui à la fin du mois pour ce mois-ci", () => {
    expect(eventDateWindow("month", FRIDAY)).toEqual({ from: "2026-12-11", to: "2026-12-31" });
    expect(eventDateWindow("month", "2027-02-03")).toEqual({ from: "2027-02-03", to: "2027-02-28" });
  });

  it("donne le jour choisi, s'il est valide et pas passé", () => {
    expect(eventDateWindow("day", FRIDAY, "2027-01-09")).toEqual({ from: "2027-01-09", to: "2027-01-09" });
    expect(eventDateWindow("day", FRIDAY, FRIDAY)).toEqual({ from: FRIDAY, to: FRIDAY });
    expect(eventDateWindow("day", FRIDAY, "2026-12-10")).toBeNull();
    expect(eventDateWindow("day", FRIDAY, "")).toBeNull();
    expect(eventDateWindow("day", FRIDAY, "09/01/2027")).toBeNull();
  });
});

describe("isInDateWindow", () => {
  const w = { from: "2026-12-12", to: "2026-12-13" };

  it("garde tout sans fenêtre", () => {
    expect(isInDateWindow({}, null)).toBe(true);
  });

  it("garde un événement qui a lieu pendant la fenêtre", () => {
    expect(isInDateWindow({ startDate: "2026-12-12", endDate: "2026-12-12" }, w)).toBe(true);
    expect(isInDateWindow({ startDate: "2026-12-13" }, w)).toBe(true);
    expect(isInDateWindow({ startDate: "2026-12-01", endDate: "2026-12-20" }, w)).toBe(true);
    expect(isInDateWindow({ startDate: "2026-12-10", endDate: "2026-12-12" }, w)).toBe(true);
  });

  it("écarte un événement avant, après ou sans date", () => {
    expect(isInDateWindow({ startDate: "2026-12-14" }, w)).toBe(false);
    expect(isInDateWindow({ startDate: "2026-12-01", endDate: "2026-12-11" }, w)).toBe(false);
    expect(isInDateWindow({ startDate: "2026-12-11" }, w)).toBe(false);
    expect(isInDateWindow({}, w)).toBe(false);
  });
});

describe("parseDateWindow", () => {
  it("lit une fenêtre valide", () => {
    expect(parseDateWindow("2026-12-12", "2026-12-13")).toEqual({ from: "2026-12-12", to: "2026-12-13" });
    expect(parseDateWindow("2026-12-12", "2026-12-12")).toEqual({ from: "2026-12-12", to: "2026-12-12" });
  });

  it("refuse une date mal formée, inversée ou une fenêtre trop longue", () => {
    expect(parseDateWindow("12/12/2026", "2026-12-13")).toBeNull();
    expect(parseDateWindow("2026-12-12", null)).toBeNull();
    expect(parseDateWindow("2026-12-13", "2026-12-12")).toBeNull();
    expect(parseDateWindow("2026-02-30", "2026-03-01")).toBeNull();
    expect(parseDateWindow("2026-12-01", "2027-06-01")).toBeNull();
    expect(MAX_DATE_WINDOW_DAYS).toBeGreaterThanOrEqual(31);
  });
});

describe("fournisseurs filtrés par date", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T10:00:00Z"));
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const calledUrl = () => new URL(String(fetchMock.mock.calls[0][0]));

  it("Ticketmaster demande les événements de la fenêtre", async () => {
    const { TicketmasterEventAdapter } = await import("@/src/adapters/events/ticketmaster.adapter");
    await new TicketmasterEventAdapter().searchEvents({ query: "Paris", city: "Paris", from: "2026-12-12", to: "2026-12-13" });
    const sp = calledUrl().searchParams;
    expect(sp.get("startDateTime")).toBe("2026-12-12T00:00:00Z");
    expect(sp.get("endDateTime")).toBe("2026-12-13T23:59:59Z");
  });

  it("Ticketmaster ne borne pas les dates sans fenêtre", async () => {
    const { TicketmasterEventAdapter } = await import("@/src/adapters/events/ticketmaster.adapter");
    await new TicketmasterEventAdapter().searchEvents({ query: "Paris", city: "Paris" });
    const sp = calledUrl().searchParams;
    expect(sp.has("startDateTime")).toBe(false);
    expect(sp.has("endDateTime")).toBe(false);
  });

  it("OpenAgenda / OpenData demande les événements qui ont lieu pendant la fenêtre", async () => {
    const { OpenDataEventAdapter } = await import("@/src/adapters/events/opendata.adapter");
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ results: [] }) });
    await new OpenDataEventAdapter().searchEvents({ query: "Paris", city: "Paris", from: "2026-12-12", to: "2026-12-13" });
    const where = calledUrl().searchParams.get("where") ?? "";
    expect(where).toContain("lastdate_end >= date'2026-12-12'");
    expect(where).toContain("firstdate_begin < date'2026-12-14'");
    expect(where).not.toContain("firstdate_begin >= now()");
  });

  it("OpenAgenda / OpenData garde les événements à venir sans fenêtre", async () => {
    const { OpenDataEventAdapter } = await import("@/src/adapters/events/opendata.adapter");
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ results: [] }) });
    await new OpenDataEventAdapter().searchEvents({ query: "Paris", city: "Paris" });
    expect(calledUrl().searchParams.get("where")).toContain("firstdate_begin >= now()");
  });
});

describe("GET /api/events/search avec une fenêtre de dates", () => {
  const searchEventIdeas = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T10:00:00Z"));
    vi.resetModules();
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

  const get = async (qs: string) => {
    const { GET } = await import("@/src/app/api/events/search/route");
    return GET(new NextRequest(`http://localhost/api/events/search?${qs}`));
  };

  it("transmet la fenêtre aux idées de sortie", async () => {
    const res = await get("cities=Paris&from=2026-12-12&to=2026-12-13");
    expect(res.status).toBe(200);
    expect(searchEventIdeas).toHaveBeenCalledWith(["Paris"], undefined, { from: "2026-12-12", to: "2026-12-13" });
  });

  it("garde le comportement actuel sans fenêtre", async () => {
    const res = await get("cities=Paris");
    expect(res.status).toBe(200);
    expect(searchEventIdeas.mock.calls[0][2]).toBeUndefined();
  });

  it("refuse une fenêtre invalide", async () => {
    const res = await get("cities=Paris&from=2026-12-13&to=2026-12-12");
    expect(res.status).toBe(400);
    expect(searchEventIdeas).not.toHaveBeenCalled();
  });
});
