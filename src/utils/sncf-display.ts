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

/**
 * Train family shown to travellers. Since the SNCF API change of 24 November 2026, every
 * TGV comes back as commercial_mode "Train"; the physical_mode link still says
 * LongDistanceTrain. TER, Intercités, RER… keep their own commercial mode.
 */
export function sncfTrainType(di: SncfDisplayInfo | undefined, links: SncfLink[] | undefined): string {
  const commercial = (di?.commercial_mode ?? "").trim();
  if (commercial && commercial.toLowerCase() !== "train") return commercial;
  const physical = links?.find((l) => l.type === "physical_mode")?.id ?? "";
  if (/LongDistanceTrain$/.test(physical) || /\bTGV\b/i.test(di?.name ?? "")) return "TGV";
  return commercial || "Train";
}

/** Train number: trip_short_name now; headsign used to carry it but now holds the destination. */
export function sncfTrainNumber(di: SncfDisplayInfo | undefined): string {
  const candidates = [di?.trip_short_name, di?.headsign, di?.code].map((v) => (v ?? "").trim());
  return candidates.find((v) => /^\d{2,6}$/.test(v)) ?? "";
}

/** "TGV", "TER", "RER B", "Métro 4": the line letter only means something for urban lines. */
export function sncfTrainName(di: SncfDisplayInfo | undefined, links: SncfLink[] | undefined): string {
  const type = sncfTrainType(di, links);
  const line = (di?.label ?? di?.code ?? "").trim();
  const isLine = LINE_MODES.some((m) => type.toUpperCase().includes(m));
  return isLine && line ? `${type} ${line}` : type;
}

/** Fare in euros, or undefined when the API has no fare (found: false, total "0.0"). */
export function sncfFare(fare: { found?: boolean; total?: { value?: string } } | undefined): number | undefined {
  if (!fare || fare.found === false) return undefined;
  const cents = Number(fare.total?.value);
  return Number.isFinite(cents) && cents > 0 ? cents / 100 : undefined;
}
