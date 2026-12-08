import { afterEach, describe, expect, it, vi } from "vitest";
import { OpenAgendaEventAdapter, OpenDataEventAdapter } from "@/src/adapters/events/opendata.adapter";

afterEach(() => vi.unstubAllGlobals());

const record = (extra: Record<string, unknown> = {}) => ({
  uid: "41413314",
  title_fr: "Des Dragons dans les halls",
  daterange_fr: "Mardi 1 décembre, 20h00",
  location_name: "tnba - Théâtre national de Bordeaux Aquitaine",
  location_address: "3 Place Pierre Renaudel, Bordeaux",
  location_city: "Bordeaux",
  location_coordinates: { lat: 44.831396, lon: -0.561188 },
  firstdate_begin: "2026-12-01T19:00:00+00:00",
  lastdate_end: "2026-12-01T21:00:00+00:00",
  ...extra,
});

const stub = (results: unknown[]) => {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ results }) });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

const search = (adapter = new OpenDataEventAdapter()) => adapter.searchEvents({ query: "Bordeaux", city: "Bordeaux", limit: 10 });

describe("OpenAgenda et Open Data IDF : détails de l'événement", () => {
  it("demande la description, l'image, le statut et le mode de participation", async () => {
    const fetchMock = stub([]);
    await search();
    const select = new URL(String(fetchMock.mock.calls[0][0])).searchParams.get("select")?.split(",") ?? [];
    expect(select).toEqual(expect.arrayContaining(["description_fr", "image", "status", "attendancemode", "location_name"]));
  });

  it("garde le lieu, la description, l'image, le statut et le mode de participation", async () => {
    stub([
      record({
        description_fr: "  Un spectacle\n jeune public.  ",
        image: "https://cdn.openagenda.com/main/dragons.base.image.jpg",
        status: JSON.stringify({ id: 6, label: { fr: "Annulé" } }),
        attendancemode: JSON.stringify({ id: 3, label: { fr: "Mixte" } }),
      }),
    ]);
    const [venue] = await search(new OpenAgendaEventAdapter());
    expect(venue.id).toBe("oa-41413314");
    expect(venue.details).toEqual({
      venueName: "tnba - Théâtre national de Bordeaux Aquitaine",
      description: "Un spectacle jeune public.",
      image: "https://cdn.openagenda.com/main/dragons.base.image.jpg",
      status: "cancelled",
      attendance: "mixed",
    });
  });

  it("traduit les statuts OpenAgenda", async () => {
    stub([1, 2, 3, 4, 5, 6, 99].map((id) => record({ uid: String(id), status: JSON.stringify({ id }) })));
    const statuses = (await search()).map((v) => v.details?.status);
    expect(statuses).toEqual(["scheduled", "rescheduled", "movedOnline", "postponed", "scheduled", "cancelled", undefined]);
  });

  it("traduit les modes de participation OpenAgenda", async () => {
    stub([1, 2, 3, 99].map((id) => record({ uid: String(id), attendancemode: JSON.stringify({ id }) })));
    const modes = (await search()).map((v) => v.details?.attendance);
    expect(modes).toEqual(["offline", "online", "mixed", undefined]);
  });

  it("ignore un statut illisible, une image non https et les champs vides", async () => {
    stub([
      record({
        location_name: null,
        description_fr: "   ",
        image: "http://cdn.openagenda.com/insecure.jpg",
        status: "pas du JSON",
        attendancemode: null,
      }),
    ]);
    const [venue] = await search();
    expect(venue.details ?? {}).toEqual({});
  });
});
