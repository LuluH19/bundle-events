import type { LatLng, PriceLeg, PriceQuote } from "@/src/types";
import { apiCacheConfig, pricesConfig } from "@/src/config";
import { cached } from "@/src/lib/api-cache";
import { nearbySncfStations, uicFromStopArea } from "@/src/lib/sncf-stations";
import { haversineDistance } from "@/src/utils/algorithms/geodesic";

/** Official SNCF fare grids (2nd class, "Tarif Normal"), one record per origin-destination and carrier. */
const DATASETS = [
  { id: "tarifs-tgv-inoui-ouigo", from: "gare_origine_code_uic", to: "gare_destination_code_uic", min: "prix_minimum", max: "prix_maximum" },
  { id: "tarifs-intercites", from: "origine_uic8", to: "destination_uic8", min: "prix_min", max: "prix_max" },
] as const;

const FARE_FILTER = `classe="2" and profil_tarifaire="Tarif Normal"`;

type TariffRecord = Record<string, string | number | null | undefined>;

export function parseTariffRecords(records: { min: unknown; max: unknown }[]): PriceQuote | null {
  const mins = records.map((r) => Number(r.min)).filter((n) => Number.isFinite(n) && n > 0);
  const maxs = records.map((r) => Number(r.max)).filter((n) => Number.isFinite(n) && n > 0);
  if (!mins.length) return null;
  const amount = Math.round(Math.min(...mins));
  const max = maxs.length ? Math.round(Math.max(...maxs)) : undefined;
  return { amount, max: max && max > amount ? max : undefined, source: "tariff", provider: "SNCF" };
}

const quoted = (codes: string[]) => codes.map((c) => `"${c}"`).join(",");

/** UIC8 codes that appear in at least one fare grid (~350 stations). An array: cache payloads are JSON. */
async function fetchTariffUics(): Promise<string[]> {
  const fields = DATASETS.flatMap((ds) => [ds.from, ds.to].map((field) => ({ id: ds.id, field })));
  const lists = await Promise.all(
    fields.map(async ({ id, field }) => {
      const params = new URLSearchParams({ select: `${field} as uic`, group_by: field, where: FARE_FILTER });
      const res = await fetch(`${pricesConfig.sncfOpenDataUrl}/${id}/exports/json?${params}`, {
        signal: AbortSignal.timeout(pricesConfig.timeoutMs),
      });
      if (!res.ok) throw new Error(`SNCF open data: HTTP ${res.status}`);
      const rows = (await res.json()) as { uic?: string | null }[];
      return rows.map((r) => r.uic).filter((c): c is string => !!c);
    })
  );
  const uics = [...new Set(lists.flat())];
  if (!uics.length) throw new Error("SNCF open data: empty fare grids");
  return uics;
}

/**
 * A list read through `cached()`, or the error that stopped it. The caller rethrows that
 * error as is: the outer `cached()` then sees an `UpstreamUnavailableError` already counted
 * by the breaker, and does not count it again.
 */
type Loaded<T> = { data: T; error?: undefined } | { data: null; error: unknown };

/** `data: null` when the grids cannot be listed: candidates are then left unfiltered. */
async function tariffUics(): Promise<Loaded<Set<string>>> {
  try {
    const { data } = await cached({
      provider: "sncf-opendata",
      key: "tariff-uics",
      ...apiCacheConfig.policies.tariffStations,
      fetcher: fetchTariffUics,
    });
    return { data: new Set(data) };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Keep the nearest stations that have a fare in the grids. Without this filter
 * the closest stops near a venue are often RER / TER halts that no grid lists
 * (Stade de France, La Défense, Chamonix) and the main-line station is cut off.
 */
export function pickTariffUics(nearestFirst: string[], priced: Set<string> | null, limit: number): string[] {
  const unique = [...new Set(nearestFirst)];
  return (priced ? unique.filter((c) => priced.has(c)) : unique).slice(0, limit);
}

export interface UicStation {
  uics: string[];
  coords: LatLng;
}

type StationRow = { codes_uic?: string | null; position_geographique?: { lat?: number; lon?: number } | null };

export function parseUicStations(rows: StationRow[]): UicStation[] {
  return rows.flatMap((r) => {
    const uics = String(r.codes_uic ?? "")
      .split(";")
      .map((c) => c.trim())
      .filter((c) => /^\d{8}$/.test(c));
    const lat = Number(r.position_geographique?.lat);
    const lng = Number(r.position_geographique?.lon);
    if (!uics.length || !Number.isFinite(lat) || !Number.isFinite(lng)) return [];
    return [{ uics, coords: { lat, lng } }];
  });
}

async function fetchUicStations(): Promise<UicStation[]> {
  const params = new URLSearchParams({ select: "codes_uic,position_geographique" });
  const res = await fetch(`${pricesConfig.sncfOpenDataUrl}/gares-de-voyageurs/exports/json?${params}`, {
    signal: AbortSignal.timeout(pricesConfig.timeoutMs),
  });
  if (!res.ok) throw new Error(`SNCF open data: HTTP ${res.status}`);
  const stations = parseUicStations((await res.json()) as StationRow[]);
  if (!stations.length) throw new Error("SNCF open data: empty station list");
  return stations;
}

async function uicStations(): Promise<Loaded<UicStation[]>> {
  try {
    const { data } = await cached({
      provider: "sncf-opendata",
      key: "stations",
      ...apiCacheConfig.policies.tariffStations,
      fetcher: fetchUicStations,
    });
    return { data };
  } catch (error) {
    return { data: null, error };
  }
}

export function nearestUics(point: LatLng, stations: UicStation[], radiusKm: number): string[] {
  return stations
    .map((s) => ({ uics: s.uics, d: haversineDistance(point, s.coords) }))
    .filter((s) => s.d <= radiusKm)
    .sort((a, b) => a.d - b.d)
    .flatMap((s) => s.uics);
}

async function nearbyUics(end: PriceLeg["from"], priced: Promise<Loaded<Set<string>>>): Promise<string[]> {
  const [navitia, openData, set] = await Promise.all([
    nearbySncfStations(end.coords, pricesConfig.stationRadiusKm, Number.POSITIVE_INFINITY).catch(() => null),
    uicStations(),
    priced,
  ]);
  // Navitia ids no longer carry a UIC code since late 2026: open data is then the only
  // source. Without it, "no station nearby" would be an outage cached as "no fare".
  const navitiaUics = (navitia ?? []).map((s) => uicFromStopArea(s.sncfId)).filter((c): c is string => !!c);
  if (!openData.data && !navitiaUics.length) throw openData.error;
  const uics = [...nearestUics(end.coords, openData.data ?? [], pricesConfig.stationRadiusKm), ...navitiaUics];
  return pickTariffUics(uics, set.data, pricesConfig.stationCandidates);
}

async function queryDataset(ds: (typeof DATASETS)[number], from: string[], to: string[]) {
  const where =
    `((${ds.from} in (${quoted(from)}) and ${ds.to} in (${quoted(to)})) or ` +
    `(${ds.from} in (${quoted(to)}) and ${ds.to} in (${quoted(from)}))) ` +
    `and ${FARE_FILTER}`;
  const params = new URLSearchParams({ where, limit: "50" });
  const res = await fetch(`${pricesConfig.sncfOpenDataUrl}/${ds.id}/records?${params}`, {
    signal: AbortSignal.timeout(pricesConfig.timeoutMs),
  });
  if (!res.ok) throw new Error(`SNCF open data: HTTP ${res.status}`);
  const data = (await res.json()) as { results?: TariffRecord[] };
  return (data.results ?? []).map((r) => ({ min: r[ds.min], max: r[ds.max] }));
}

/**
 * `null` when no grid has a fare between stations near both ends (a real answer, cached).
 * Throws when a grid, the station lists or the list of priced stations cannot be read:
 * a partial range or an unfiltered "no fare" must not be cached (stale copy or client estimate).
 */
export async function sncfTariffQuote(leg: PriceLeg): Promise<PriceQuote | null> {
  const priced = tariffUics();
  const [from, to] = await Promise.all([nearbyUics(leg.from, priced), nearbyUics(leg.to, priced)]);
  // Unfiltered candidates are a superset: none of them means no station at all.
  if (!from.length || !to.length) return null;
  const { error: pricedError } = await priced;

  const results = await Promise.allSettled(DATASETS.map((ds) => queryDataset(ds, from, to)));
  if (results.some((r) => r.status === "rejected")) throw new Error("SNCF fare grids unreachable");
  const quote = parseTariffRecords(results.flatMap((r) => (r.status === "fulfilled" ? r.value : [])));
  if (!quote && pricedError) throw pricedError;
  return quote;
}
