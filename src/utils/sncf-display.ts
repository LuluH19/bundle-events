export interface SncfDisplayInfo {
  commercial_mode?: string;
  label?: string;
  code?: string;
  headsign?: string;
  trip_short_name?: string;
  name?: string;
}

export interface SncfLink {
  type?: string;
  id?: string;
}

const LINE_MODES = ["RER", "MÉTRO", "METRO", "TRAMWAY", "TRAM", "BUS", "TRANSILIEN"];

export function sncfTrainType(di: SncfDisplayInfo | undefined, links: SncfLink[] | undefined): string {
  const commercial = (di?.commercial_mode ?? "").trim();
  if (commercial && commercial.toLowerCase() !== "train") return commercial;
  const physical = links?.find((l) => l.type === "physical_mode")?.id ?? "";
  if (/LongDistanceTrain$/.test(physical) || /\bTGV\b/i.test(di?.name ?? "")) return "TGV";
  return commercial || "Train";
}

export function sncfTrainNumber(di: SncfDisplayInfo | undefined): string {
  const candidates = [di?.trip_short_name, di?.headsign, di?.code].map((v) => (v ?? "").trim());
  return candidates.find((v) => /^\d{2,6}$/.test(v)) ?? "";
}

export function sncfTrainName(di: SncfDisplayInfo | undefined, links: SncfLink[] | undefined): string {
  const type = sncfTrainType(di, links);
  const line = (di?.label ?? di?.code ?? "").trim();
  const isLine = LINE_MODES.some((m) => type.toUpperCase().includes(m));
  return isLine && line ? `${type} ${line}` : type;
}

export function isUrbanLine(type: string): boolean {
  return LINE_MODES.some((m) => type.toUpperCase().includes(m));
}

export function railProfiles(type: string): string[] {
  return type.toUpperCase().includes("TGV") ? ["tgv_all", "all_tracks", "non_tgv"] : ["all_tracks", "non_tgv", "tgv_all"];
}

export function sncfFare(fare: { found?: boolean; total?: { value?: string } } | undefined): number | undefined {
  if (!fare || fare.found === false) return undefined;
  const cents = Number(fare.total?.value);
  return Number.isFinite(cents) && cents > 0 ? cents / 100 : undefined;
}

export interface SncfPlatformSection {
  from?: { stop_point?: { platform_code?: string } };
  to?: { stop_point?: { platform_code?: string } };
  stop_date_times?: { stop_point?: { platform_code?: string } }[];
}

export function sncfPlatform(section: SncfPlatformSection | undefined, side: "from" | "to"): string | undefined {
  if (!section) return undefined;
  const direct = section[side]?.stop_point?.platform_code?.trim();
  if (direct) return direct;
  const stops = section.stop_date_times;
  if (!stops?.length) return undefined;
  const stop = side === "from" ? stops[0] : stops[stops.length - 1];
  const fallback = stop?.stop_point?.platform_code?.trim();
  return fallback || undefined;
}

export function formatTransferPlatforms(arrivalPlatform?: string, departurePlatform?: string): string | null {
  const arr = arrivalPlatform?.trim();
  const dep = departurePlatform?.trim();
  if (arr && dep) return `Arrivée voie ${arr} → Départ voie ${dep}`;
  if (arr) return `Arrivée voie ${arr}`;
  if (dep) return `Départ voie ${dep}`;
  return null;
}
