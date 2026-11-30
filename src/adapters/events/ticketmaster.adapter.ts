import { EventDetails, EventProvider, EventSearchCriteria, EventStatus, Venue } from "@/src/types";
import { eventsConfig } from "@/src/config";
import { compactEventDetails, EVENT_DESCRIPTION_MAX_LENGTH } from "@/src/utils/event-details";
import { cleanText, httpsUrl } from "@/src/utils/format";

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

/** Widest https image, 16:9 first (the ratio Google prefers for events). */
function pickImage(images: TicketmasterImage[] = []): string | undefined {
  const secure = images.filter((i) => httpsUrl(i.url));
  const widest = (list: TicketmasterImage[]) =>
    list.reduce<TicketmasterImage | undefined>((best, i) => ((i.width ?? 0) > (best?.width ?? -1) ? i : best), undefined);
  return httpsUrl((widest(secure.filter((i) => i.ratio === "16_9")) ?? widest(secure))?.url);
}

/** Lowest valid starting price; Ticketmaster may send a range without `min` or currency. */
function pickPrice(ranges: TicketmasterEvent["priceRanges"] = []): EventDetails["price"] {
  const valid = ranges.flatMap(({ min, currency }) =>
    typeof min === "number" && Number.isFinite(min) && currency?.trim() ? [{ min, currency: currency.trim() }] : []
  );
  return valid.sort((a, b) => a.min - b.min)[0];
}

function mapTicketmasterDetails(e: TicketmasterEvent, venue: TicketmasterVenue): EventDetails | undefined {
  return compactEventDetails({
    venueName: venue.name?.trim(),
    description: cleanText(e.info, EVENT_DESCRIPTION_MAX_LENGTH),
    image: pickImage(e.images),
    url: httpsUrl(e.url),
    status: TICKETMASTER_STATUS[e.dates?.status?.code?.toLowerCase() ?? ""],
    performers: (e._embedded?.attractions ?? []).map((a) => a.name?.trim() ?? "").filter(Boolean),
    organizer: e.promoter?.name?.trim(),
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

export function mapTicketmasterEvents(events: TicketmasterEvent[]): Venue[] {
  return events.flatMap((e) => {
    const v = e._embedded?.venues?.[0];
    const lat = Number(v?.location?.latitude);
    const lng = Number(v?.location?.longitude);
    if (!v || !Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return [];
    const details = mapTicketmasterDetails(e, v);
    return [
      {
        id: `tm-${e.id}`,
        name: e.name,
        address: [v.name, v.address?.line1, [v.postalCode, v.city?.name].filter(Boolean).join(" ")].filter(Boolean).join(", "),
        coords: { lat, lng },
        city: v.city?.name ?? "",
        dateLabel: formatTicketmasterDate(e.dates?.start?.localDate, e.dates?.start?.localTime),
        startDate: e.dates?.start?.localDate,
        endDate: e.dates?.start?.localDate,
        ...(details ? { details } : {}),
      },
    ];
  });
}

export class TicketmasterEventAdapter implements EventProvider {
  private async fetchEvents(params: Record<string, string>): Promise<TicketmasterEvent[]> {
    const { apiKey, baseUrl, countryCode, locale } = eventsConfig.ticketmaster;
    const search = new URLSearchParams({ apikey: apiKey, countryCode, locale, sort: "date,asc", ...params });
    const res = await fetch(`${baseUrl}?${search}`, { signal: AbortSignal.timeout(eventsConfig.timeoutMs) });
    if (!res.ok) throw new Error(`Ticketmaster error: ${res.status}`);
    const data: { _embedded?: { events?: TicketmasterEvent[] } } = await res.json();
    return data._embedded?.events ?? [];
  }

  async searchEvents({ query, city, limit = eventsConfig.defaultLimit, ticketmasterClassification }: EventSearchCriteria): Promise<Venue[]> {
    const q = query.trim();
    if (!q || !eventsConfig.ticketmaster.apiKey) return [];
    const size = String(limit);
    if (city) {
      const params: Record<string, string> = { city, size };
      if (ticketmasterClassification) params.classificationName = ticketmasterClassification;
      return mapTicketmasterEvents(await this.fetchEvents(params));
    }
    const byKeyword = await this.fetchEvents({ keyword: q, size });
    const events = byKeyword.length > 0 ? byKeyword : await this.fetchEvents({ city: q, size });
    return mapTicketmasterEvents(events);
  }
}
