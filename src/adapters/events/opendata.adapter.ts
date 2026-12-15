import { EventAttendance, EventDetails, EventProvider, EventSearchCriteria, EventStatus, Venue } from "@/src/types";
import { eventsConfig } from "@/src/config";
import { addDaysIso, parisHourMinute, parisIsoDate } from "@/src/utils/date";
import { parseDateWindow } from "@/src/utils/event-dates";
import { compactEventDetails, EVENT_DESCRIPTION_MAX_LENGTH } from "@/src/utils/event-details";
import { cleanText, httpsUrl } from "@/src/utils/format";

interface OpenDataEventRecord {
  uid: string;
  title_fr: string | null;
  daterange_fr?: string | null;
  location_name?: string | null;
  location_address?: string | null;
  location_city?: string | null;
  location_coordinates?: { lat: number; lon: number } | null;
  firstdate_begin?: string | null;
  lastdate_end?: string | null;
  description_fr?: string | null;
  image?: string | null;
  /** JSON text such as `{"id": 6, "label": {"fr": "Annulé"}}` (an object is accepted too). */
  status?: unknown;
  /** JSON text such as `{"id": 1, "label": {"fr": "Sur place"}}` (an object is accepted too). */
  attendancemode?: unknown;
}

/** OpenAgenda status ids; 5 ("complet") is still a scheduled event. */
const OPENAGENDA_STATUS: Record<number, EventStatus> = {
  1: "scheduled",
  2: "rescheduled",
  3: "movedOnline",
  4: "postponed",
  5: "scheduled",
  6: "cancelled",
};

const OPENAGENDA_ATTENDANCE: Record<number, EventAttendance> = { 1: "offline", 2: "online", 3: "mixed" };

/** The `id` of an OpenAgenda `{ id, label }` field, sent as JSON text; undefined when unreadable. */
function openAgendaId(value: unknown): number | undefined {
  let parsed = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return undefined;
    }
  }
  if (!parsed || typeof parsed !== "object") return undefined;
  const id = Number((parsed as { id?: unknown }).id);
  return Number.isInteger(id) ? id : undefined;
}

function mapOpenDataDetails(r: OpenDataEventRecord): EventDetails | undefined {
  const status = openAgendaId(r.status);
  const attendance = openAgendaId(r.attendancemode);
  return compactEventDetails({
    venueName: r.location_name?.trim(),
    description: cleanText(r.description_fr, EVENT_DESCRIPTION_MAX_LENGTH),
    image: httpsUrl(r.image),
    status: status === undefined ? undefined : OPENAGENDA_STATUS[status],
    attendance: attendance === undefined ? undefined : OPENAGENDA_ATTENDANCE[attendance],
  });
}

const DAY_MS = 86400000;
const DATED_ROWS_FACTOR = 5;
const MAX_ROWS = 100;

export function isShortEvent(first?: string | null, last?: string | null, maxDays = eventsConfig.maxEventSpanDays): boolean {
  if (!first || !last) return false;
  const span = (Date.parse(last) - Date.parse(first)) / DAY_MS;
  return !Number.isFinite(span) || span <= maxDays;
}

interface OpenDataSource {
  baseUrl: string;
  extraFilter: string;
}

export class OpenDataEventAdapter implements EventProvider {
  constructor(
    private readonly source: OpenDataSource = eventsConfig.openDataIdf,
    private readonly idPrefix = ""
  ) {}

  async searchEvents({ query, city, limit = eventsConfig.defaultLimit, keywords, from, to }: EventSearchCriteria): Promise<Venue[]> {
    const q = query.trim().replace(/["\\]/g, "").replace(/[-‐–—’']+/g, " ").replace(/\s+/g, " ");
    if (!q) return [];
    const c = city?.trim().replace(/["\\]/g, "");

    const recent = `firstdate_begin >= now(days=-${eventsConfig.maxEventSpanDays})`;
    const ideas = (keywords?.length ? keywords : eventsConfig.ideaKeywords)
      .map((k) => {
        const match = `search(keywords_fr, "${k}") OR search(title_fr, "${k}")`;
        return k === "musée" ? `${match} OR search(location_name, "musée")` : match;
      })
      .join(" OR ");
    const window = parseDateWindow(from ?? null, to ?? null);
    const startsToday = !!window && window.from <= (parisIsoDate(new Date().toISOString()) ?? "");
    const upcoming = window
      ? [
          startsToday ? "lastdate_end >= now()" : `lastdate_end >= date'${window.from}'`,
          `firstdate_begin < date'${addDaysIso(window.to, 1)}'`,
          `firstdate_begin >= date'${addDaysIso(window.from, -eventsConfig.maxEventSpanDays)}'`,
          `lastdate_end < date'${addDaysIso(window.to, eventsConfig.maxEventSpanDays + 1)}'`,
        ]
      : ["firstdate_begin >= now()"];
    const filters = c
      ? [`search(location_city, "${c}")`, `(${ideas})`, "location_coordinates IS NOT NULL", ...upcoming, this.source.extraFilter]
      : [
          `(search(title_fr, "${q}") OR search(location_name, "${q}") OR search(location_city, "${q}"))`,
          "location_coordinates IS NOT NULL",
          "lastdate_end >= now()",
          recent,
          this.source.extraFilter,
        ];

    const params = new URLSearchParams({
      where: filters.filter(Boolean).join(" AND "),
      order_by: "firstdate_begin",
      limit: String(window ? Math.min(limit * DATED_ROWS_FACTOR, MAX_ROWS) : limit * 2),
      select:
        "uid,title_fr,daterange_fr,location_name,location_address,location_city,location_coordinates,firstdate_begin,lastdate_end,description_fr,image,status,attendancemode",
    });

    const res = await fetch(`${this.source.baseUrl}?${params}`, {
      signal: AbortSignal.timeout(eventsConfig.timeoutMs),
    });
    if (!res.ok) throw new Error(`Events API error: ${res.status}`);

    const data: { results?: OpenDataEventRecord[] } = await res.json();
    const records = (data.results ?? []).filter((r) => isShortEvent(r.firstdate_begin, r.lastdate_end)).slice(0, limit);
    return records.flatMap((r) => {
      const c = r.location_coordinates;
      if (!c || !r.title_fr) return [];
      const details = mapOpenDataDetails(r);
      const startTime = parisHourMinute(r.firstdate_begin);
      return [
        {
          id: `${this.idPrefix}${r.uid}`,
          name: r.title_fr,
          address: [r.location_name, r.location_address].filter(Boolean).join(", "),
          coords: { lat: c.lat, lng: c.lon },
          city: r.location_city ?? "",
          dateLabel: r.daterange_fr ?? undefined,
          startDate: parisIsoDate(r.firstdate_begin),
          ...(startTime ? { startTime } : {}),
          endDate: parisIsoDate(r.lastdate_end),
          ...(details ? { details } : {}),
        },
      ];
    });
  }
}

export class OpenAgendaEventAdapter extends OpenDataEventAdapter {
  constructor() {
    super(eventsConfig.openAgenda, "oa-");
  }
}
