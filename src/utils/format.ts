import { isClockTime, localIsoMs, toLocalIso } from "@/src/utils/date";

export function formatDuration(min: number) {
  if (!Number.isFinite(min)) return "";
  const total = Math.round(Math.max(0, min));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return `${h}h${m.toString().padStart(2, "0")}`;
}

export function formatDistance(km: number) {
  if (!Number.isFinite(km)) return "";
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(km < 10 ? 1 : 0)} km`;
}

/** "HH:mm" of a clock time or local ISO date-time; "" for anything else, never "NaN" or the raw value. */
export function timeOf(s: string | null | undefined) {
  if (!s) return "";
  if (isClockTime(s)) return s.slice(0, 5);
  const iso = toLocalIso(s);
  return iso ? iso.slice(11, 16) : "";
}

export function capitalizeFirst(text: string): string {
  return text.trim().replace(/^([^\p{L}\p{N}]*)(\p{L})/u, (_, lead: string, letter: string) => lead + letter.toUpperCase());
}

const HTML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Escapes text for HTML strings (map popups): names come from third-party APIs and shared bundles. */
export function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

export function legCost(amount: number, mode?: string): string {
  return mode === "car" && amount < 1 ? "< 1 €" : `${amount} €`;
}

export function spanMinutes(from?: string, to?: string): number | null {
  if (!from || !to) return null;
  const minutes = (localIsoMs(to) - localIsoMs(from)) / 60000;
  return Number.isFinite(minutes) && minutes > 0 ? minutes : null;
}

const HTML_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };

/**
 * Plain text from provider text that may hold HTML: strips tags, decodes basic entities
 * (one pass, so "&amp;lt;" stays "&lt;"), collapses whitespace and cuts at `maxLength`
 * with a final "…". Returns "" for anything that is not a string.
 */
export function cleanText(value: unknown, maxLength = Infinity): string {
  if (typeof value !== "string") return "";
  const text = value
    .replace(/<[^>]*>/g, " ")
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/gi, (_, name: string) => HTML_ENTITIES[name.toLowerCase()])
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= maxLength) return text;
  const cut = text.slice(0, Math.max(0, maxLength - 1));
  const space = cut.lastIndexOf(" ");
  return `${(space > maxLength * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** The URL itself when it is an absolute https URL, otherwise undefined. */
export function httpsUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const url = value.trim();
  try {
    return new URL(url).protocol === "https:" ? url : undefined;
  } catch {
    return undefined;
  }
}

export function bindPunctuation(text: string): string {
  return text.replace(/ ([?!:;»])/g, "\u00a0$1").replace(/« /g, "«\u00a0");
}
