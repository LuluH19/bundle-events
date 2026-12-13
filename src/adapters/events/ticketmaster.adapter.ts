import { EventDetails, EventProvider, EventSearchCriteria, EventStatus, Venue } from "@/src/types";
import { eventsConfig } from "@/src/config";
import { parisIsoDate } from "@/src/utils/date";
import { parseDateWindow } from "@/src/utils/event-dates";
import { compactEventDetails, EVENT_DESCRIPTION_MAX_LENGTH } from "@/src/utils/event-details";
import { cleanText, httpsUrl } from "@/src/utils/format";
import { hourMinute } from "@/src/utils/date";

interface TicketmasterVenue {
  name?: string;
  address?: { line1?: string };
  city?: { name?: string };
  postalCode?: string;
  location?: { latitude?: string; longitude?: string };
}

interface TicketmasterImage {
  ratio?: string;
  url?: string;
  width?: number;
  height?: number;
}

interface TicketmasterEvent {
  id: string;
  name: string;
  url?: string;
  /** Ticketmaster France puts its event text here; `info` stays empty. */
  description?: string;
  info?: string;
  images?: TicketmasterImage[];
  dates?: { start?: { localDate?: string; localTime?: string }; status?: { code?: string } };
  promoter?: { name?: string };
  priceRanges?: { type?: string; currency?: string; min?: number; max?: number }[];
  _embedded?: { venues?: TicketmasterVenue[]; attractions?: { name?: string }[] };
}

const TICKETMASTER_STATUS: Record<string, EventStatus> = {
  onsale: "scheduled",
  offsale: "scheduled",
  cancelled: "cancelled",
  canceled: "cancelled",
  postponed: "postponed",
  rescheduled: "rescheduled",
};

function ticketmasterStatus(code: unknown): EventStatus | undefined {
  const key = text(code).toLowerCase();
  return Object.hasOwn(TICKETMASTER_STATUS, key) ? TICKETMASTER_STATUS[key] : undefined;
}

/** More names add nothing to the markup and only grow the cached lists. */
const MAX_PERFORMERS = 10;

/** Details are optional: a null or mistyped field must never throw and drop the whole response. */
const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const objects = <T extends object>(value: unknown): T[] =>
  Array.isArray(value) ? value.filter((item): item is T => !!item && typeof item === "object") : [];

/** Widest https image, 16:9 first (the ratio Google prefers for events). */
function pickImage(images: unknown): string | undefined {
  const secure = objects<TicketmasterImage>(images).filter((i) => httpsUrl(i.url));
  const width = (i: TicketmasterImage | undefined) => (typeof i?.width === "number" ? i.width : 0);
  const widest = (list: TicketmasterImage[]) =>
    list.reduce<TicketmasterImage | undefined>((best, i) => (!best || width(i) > width(best) ? i : best), undefined);
  return httpsUrl((widest(secure.filter((i) => i.ratio === "16_9")) ?? widest(secure))?.url);
}

/** Lowest valid starting price; Ticketmaster may send a range without `min` or currency. */
function pickPrice(ranges: unknown): EventDetails["price"] {
  const valid = objects<NonNullable<TicketmasterEvent["priceRanges"]>[number]>(ranges).flatMap(({ min, currency }) =>
    typeof min === "number" && Number.isFinite(min) && text(currency) ? [{ min, currency: text(currency) }] : []
  );
  return valid.sort((a, b) => a.min - b.min)[0];
}

function mapTicketmasterDetails(e: TicketmasterEvent, venue: TicketmasterVenue): EventDetails | undefined {
  return compactEventDetails({
    venueName: text(venue.name),
    description: cleanText(e.description, EVENT_DESCRIPTION_MAX_LENGTH) || cleanText(e.info, EVENT_DESCRIPTION_MAX_LENGTH),
    image: pickImage(e.images),
    url: httpsUrl(e.url),
    status: ticketmasterStatus(e.dates?.status?.code),
    performers: objects<{ name?: unknown }>(e._embedded?.attractions).map((a) => text(a.name)).filter(Boolean).slice(0, MAX_PERFORMERS),
    organizer: text(e.promoter?.name),
    price: pickPrice(e.priceRanges),
  });
}

export function formatTicketmasterDate(localDate?: string, localTime?: string): string | undefined {
  if (!localDate) return undefined;
  const [y, m, d] = localDate.split("-").map(Number);
  if (!y || !m || !d) return undefined;
  const day = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, d))
  );
  const label = day.charAt(0).toUpperCase() + day.slice(1);
  return localTime ? `${label}, ${localTime.slice(0, 5).replace(":", "h")}` : label;
}

const coord = (value: unknown): number => {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim()) return Number(value);
  return NaN;
};

export function mapTicketmasterEvents(events: TicketmasterEvent[]): Venue[] {
  return events.flatMap((e) => {
    if (!e || typeof e !== "object") return [];
    const name = text(e.name);
    const v = e._embedded?.venues?.[0];
    const lat = coord(v?.location?.latitude);
    const lng = coord(v?.location?.longitude);
    if (
      !name ||
      !v ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180 ||
      (lat === 0 && lng === 0)
    ) {
      return [];
    }
    const details = mapTicketmasterDetails(e, v);
    const startTime = hourMinute(e.dates?.start?.localTime);
    return [
      {
        id: `tm-${e.id}`,
        name,
        address: [v.name, v.address?.line1, [v.postalCode, v.city?.name].filter(Boolean).join(" ")].filter(Boolean).join(", "),
        coords: { lat, lng },
        city: v.city?.name ?? "",
        dateLabel: formatTicketmasterDate(e.dates?.start?.localDate, e.dates?.start?.localTime),
        startDate: e.dates?.start?.localDate,
        ...(startTime ? { startTime } : {}),
        endDate: e.dates?.start?.localDate,
        ...(details ? { details } : {}),
      },
    ];
  });
}

function parseTicketmasterPayload(data: unknown): TicketmasterEvent[] {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Ticketmaster error: invalid response");
  }
  const body = data as Record<string, unknown>;
  if ("fault" in body || "errors" in body || "error" in body) {
    throw new Error("Ticketmaster error: provider error envelope");
  }
  const embedded = body._embedded;
  if (embedded === undefined) {
    const page = body.page;
    if (page !== undefined) {
      if (!page || typeof page !== "object" || Array.isArray(page)) {
        throw new Error("Ticketmaster error: invalid page metadata");
      }
      const total = (page as Record<string, unknown>).totalElements;
      if (typeof total === "number" && total > 0) {
        throw new Error("Ticketmaster error: missing _embedded for non-empty page");
      }
    }
    return [];
  }
  if (!embedded || typeof embedded !== "object" || Array.isArray(embedded)) {
    throw new Error("Ticketmaster error: invalid _embedded payload");
  }
  const events = (embedded as Record<string, unknown>).events;
  if (!Array.isArray(events)) {
    throw new Error("Ticketmaster error: invalid events collection");
  }
  return events as TicketmasterEvent[];
}

export class TicketmasterEventAdapter implements EventProvider {
  private async fetchEvents(params: Record<string, string>): Promise<TicketmasterEvent[]> {
    const { apiKey, baseUrl, countryCode, locale } = eventsConfig.ticketmaster;
    const search = new URLSearchParams({ apikey: apiKey, countryCode, locale, sort: "date,asc", ...params });
    const res = await fetch(`${baseUrl}?${search}`, { signal: AbortSignal.timeout(eventsConfig.timeoutMs) });
    if (!res.ok) {
      const detail = res.status === 429 ? "429 rate limit" : String(res.status);
      throw new Error(`Ticketmaster error: ${detail}`);
    }
    return parseTicketmasterPayload(await res.json());
  }

  async searchEvents({ query, city, limit = eventsConfig.defaultLimit, ticketmasterClassification, from, to }: EventSearchCriteria): Promise<Venue[]> {
    const q = query.trim().replace(/\s+/g, " ");
    if (!q || !eventsConfig.ticketmaster.apiKey) return [];
    const size = String(limit);
    if (city) {
      const params: Record<string, string> = { city: city.trim(), size };
      if (ticketmasterClassification) params.classificationName = ticketmasterClassification;
      const window = parseDateWindow(from ?? null, to ?? null);
      if (window) {
        const now = new Date();
        const startsToday = window.from <= (parisIsoDate(now.toISOString()) ?? "");
        params.startDateTime = startsToday ? `${now.toISOString().slice(0, 19)}Z` : `${window.from}T00:00:00Z`;
        params.endDateTime = `${window.to}T23:59:59Z`;
      }
      return mapTicketmasterEvents(await this.fetchEvents(params));
    }
    return mapTicketmasterEvents(await this.fetchEvents({ keyword: q, size }));
  }
}
