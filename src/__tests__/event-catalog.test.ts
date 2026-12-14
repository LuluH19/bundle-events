import { afterEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { cityCatalog, type CatalogEvent } from "@/src/services/event-catalog";
import { normalizeName } from "@/src/utils/algorithms/venue-dedupe";

import { findEventCategory, searchEventIdeas } from "@/src/services/event-search";
import { EVENT_CATEGORIES } from "@/src/utils/constants/event-categories";

const raw = readFileSync("src/data/fallback.bin");
const catalog: { cities: Record<string, [number, number]>; museums: CatalogEvent[] } =
  JSON.parse(gunzipSync(readFileSync("src/data/fallback.gz")).toString());
const rowsOf = ([offset, length]: [number, number]): CatalogEvent[] =>
  JSON.parse(gunzipSync(raw.subarray(offset, offset + length)).toString());
const data = { events: Object.values(catalog.cities).flatMap(rowsOf) };

const fetchSource = vi.hoisted(() => vi.fn());
vi.mock("@/src/lib/api-cache", () => ({ cached: fetchSource }));
afterEach(() => {
  vi.useRealTimers();
  fetchSource.mockReset();
});

it("valide les identifiants, les catégories, les sources et la géolocalisation", () => {
  const all = [...data.events, ...catalog.museums];
  expect(new Set(all.map((v) => v.id)).size).toBe(all.length);
  const keys = EVENT_CATEGORIES.map((c) => c.id).sort().join();
  expect(all.every((row) => Object.keys(row.categories).sort().join() === keys
    && row.sourceUrl.startsWith("https://") && Math.abs(row.coords.lat) <= 90 && Math.abs(row.coords.lng) <= 180)).toBe(true);
  expect(data.events.every((e) => e.periods.length && e.periods.every(([a, b]) =>
    a <= b && a < "2028" && b >= "2027"))).toBe(true);
});

it("retrouve toutes les fiches par commune sans couper les caractères UTF-8", async () => {
  let total = 0;
  for (const [city, [offset, length]] of Object.entries(catalog.cities)) {
    const rows: CatalogEvent[] = rowsOf([offset, length]);
    if (!rows.every((r) => normalizeName(r.city) === city)) throw new Error(city);
    total += rows.length;
  }
  expect(total).toBe(data.events.length);
  expect((await cityCatalog("PARIS")).length).toBeGreaterThan(0);
  expect(await cityCatalog("constructor")).toEqual([]);
});

it("propose des musées sans inventer de date et les retire si une date est imposée", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-15T12:00Z"));
  const category = findEventCategory("musee");
  const places = await searchEventIdeas(["Paris"], category);
  expect(places.length).toBeGreaterThan(0);
  expect(places.every((v) => v.city === "Paris" && !v.startDate && v.id.startsWith("museofile-"))).toBe(true);
  expect(fetchSource).not.toHaveBeenCalled();
  fetchSource.mockResolvedValue({ data: [] });
  const day = "2027-01-03";
  const dated = await searchEventIdeas(["Paris"], category, { from: day, to: day });
  expect(dated.every((v) => v.startDate && !v.id.startsWith("museofile-"))).toBe(true);
});

it("complète les résultats avec les dates publiées sans confondre deux séances", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-15T12:00Z"));
  fetchSource.mockResolvedValue({ data: [] });
  const e = data.events.find((v) => v.id.startsWith("dt-") && v.categories.concert
    && v.startDate === v.endDate && v.startDate?.startsWith("2027"))!;
  const day = e.startDate!;
  const result = await searchEventIdeas([e.city], findEventCategory("concert"), { from: day, to: day });
  expect(result.some((v) => v.id === e.id)).toBe(true);
  const repeat = data.events.find((v) => v.id.startsWith("dt-") && v.periods.length === 2
    && v.periods[0][1] === "2027-01-01" && v.periods[1][0] > "2027-01-02")!;
  const gap = { from: "2027-01-02", to: "2027-01-02" };
  expect((await searchEventIdeas([repeat.city], undefined, gap)).some((v) => v.id === repeat.id)).toBe(false);
  vi.setSystemTime(new Date("2028-01-01T12:00Z"));
  expect(await searchEventIdeas([e.city])).toEqual([]);
});
