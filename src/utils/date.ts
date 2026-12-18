export function toDatetimeLocalValue(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function isPastDatetimeLocal(value: string, now: Date = new Date()): boolean {
  if (!value) return false;
  return value < toDatetimeLocalValue(now);
}

export function isDatetimeLocalAfter(value: string, than: string): boolean {
  if (!value || !than) return false;
  return value > than;
}

const LOCAL_ISO_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/;

/**
 * A provider or stored date-time as a local "YYYY-MM-DDTHH:mm:ss", or null when it is not a real
 * date. Keeps the wall-clock time as written and drops a trailing offset, "Z" or milliseconds:
 * Travelpayouts sends "2026-12-17T07:15:00+01:00" and the timeline shows the airport's local time.
 * Every timeline value goes through it, so "NaN-NaN-NaN" or "Invalid Date" never reaches the screen.
 */
export function toLocalIso(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const m = value.trim().match(LOCAL_ISO_RE);
  if (!m) return null;
  const [, y, mo, d, h = "00", mi = "00", s = "00"] = m;
  const date = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
  const realDay = date.getUTCMonth() === Number(mo) - 1 && date.getUTCDate() === Number(d);
  if (!realDay || Number(h) > 23 || Number(mi) > 59 || Number(s) > 59) return null;
  return `${y}-${mo}-${d}T${h}:${mi}:${s}`;
}

/** Wall-clock time of a local ISO string as UTC milliseconds, so differences ignore the device time zone. NaN when invalid. */
export function localIsoMs(value: unknown): number {
  const iso = toLocalIso(value);
  if (!iso) return NaN;
  return Date.UTC(
    Number(iso.slice(0, 4)),
    Number(iso.slice(5, 7)) - 1,
    Number(iso.slice(8, 10)),
    Number(iso.slice(11, 13)),
    Number(iso.slice(14, 16)),
    Number(iso.slice(17, 19))
  );
}

/** "HH:mm" or "HH:mm:ss" with real hours and minutes. */
export function isClockTime(value: unknown): value is string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value);
}

export function dateOnly(iso: string): string {
  return iso.slice(0, 10);
}

/** Aller et retour choisis, et le même jour calendaire. */
export function isSameDayTrip(roundTrip: boolean, checkin: string, checkout: string): boolean {
  return roundTrip && !!checkin && !!checkout && dateOnly(checkout) === dateOnly(checkin);
}

export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = dateOnly(iso).split("-").map(Number);
  const date = new Date(Date.UTC(y, (m ?? 1) - 1, (d ?? 1) + days));
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

export function toSncfDateTime(iso: string): string {
  if (!iso) return "";
  const [datePart, timePart = "00:00"] = iso.split("T");
  const date = datePart.replace(/-/g, "");
  if (date.length !== 8) return "";
  const [h = "00", m = "00", s = "00"] = timePart.split(":");
  return `${date}T${h.padStart(2, "0")}${m.padStart(2, "0")}${s.padStart(2, "0")}`;
}

export function getDaysDiff(checkin: string, checkout: string): number {
  if (!checkin) return 1;
  const start = dateOnly(checkin);
  const end = checkout ? dateOnly(checkout) : addDaysIso(start, 1);
  const from = Date.UTC(Number(start.slice(0, 4)), Number(start.slice(5, 7)) - 1, Number(start.slice(8, 10)));
  const to = Date.UTC(Number(end.slice(0, 4)), Number(end.slice(5, 7)) - 1, Number(end.slice(8, 10)));
  const diff = Math.round((to - from) / 86400000);
  return Number.isFinite(diff) ? Math.max(1, diff) : 1;
}

export function formatSncfDate(sncfDate: string): string {
  if (!sncfDate) return "";
  if (sncfDate.length < 15) return toLocalIso(sncfDate) ?? "";
  const y = sncfDate.substring(0, 4);
  const m = sncfDate.substring(4, 6);
  const d = sncfDate.substring(6, 8);
  const h = sncfDate.substring(9, 11);
  const min = sncfDate.substring(11, 13);
  const s = sncfDate.substring(13, 15);
  return toLocalIso(`${y}-${m}-${d}T${h}:${min}:${s}`) ?? "";
}

export type SearchRepresents = "departure" | "arrival";

export interface SearchDateTime {
  iso: string;
  represents: SearchRepresents;
}

export const DEFAULT_OUTBOUND_TIME = "08:00";
export const DEFAULT_RETURN_TIME = "10:00";
export const DEFAULT_DAY_TRIP_RETURN_TIME = "18:00";

const parisIsoDateFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Paris",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function parisIsoDate(iso: string | null | undefined): string | undefined {
  if (!iso) return undefined;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return undefined;
  return parisIsoDateFmt.format(d);
}

const HOUR_MINUTE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function hourMinute(value: string | null | undefined): string | undefined {
  const t = (value ?? "").trim().slice(0, 5);
  return HOUR_MINUTE.test(t) ? t : undefined;
}

const parisHourMinuteFmt = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function parisHourMinute(iso: string | null | undefined): string | undefined {
  if (!iso || !iso.includes("T")) return undefined;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return undefined;
  const t = parisHourMinuteFmt.format(d);
  return t === "00:00" ? undefined : hourMinute(t);
}

export const MAX_EVENT_DAYS = 31;

export function eventDays(start?: string, end?: string): string[] {
  const startLocal = toLocalIso(start);
  if (!startLocal) return [];
  const first = dateOnly(startLocal);
  const endLocal = toLocalIso(end);
  const endDay = endLocal ? dateOnly(endLocal) : undefined;
  const last = endDay && endDay >= first ? endDay : first;
  const days: string[] = [];
  for (let day = first; day && day <= last && days.length < MAX_EVENT_DAYS; day = addDaysIso(day, 1)) days.push(day);
  return days;
}

export function localIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function localHourMinute(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function isPastTime(dateISO: string, time: string, now: Date): boolean {
  if (!dateISO || !time) return false;
  const day = dateOnly(dateISO);
  const today = localIsoDate(now);
  if (day < today) return true;
  return day === today && time <= localHourMinute(now);
}

export function outboundSearch(checkin: string, arriveBy: string | undefined, now: Date): SearchDateTime | null {
  const day = dateOnly(checkin);
  if (!day) return null;
  if (arriveBy && !isPastTime(day, arriveBy, now)) return { iso: `${day}T${arriveBy}`, represents: "arrival" };
  if (day === localIsoDate(now)) return { iso: `${day}T${localHourMinute(now)}`, represents: "departure" };
  if (checkin.length > 10) return { iso: checkin, represents: "departure" };
  return { iso: `${day}T${DEFAULT_OUTBOUND_TIME}`, represents: "departure" };
}

export function returnSearch(
  returnDay: string,
  leaveAfter: string | undefined,
  now: Date,
  minTime?: string,
  dayTrip = false
): SearchDateTime | null {
  const day = dateOnly(returnDay);
  if (!day) return null;
  let time = leaveAfter || (dayTrip ? DEFAULT_DAY_TRIP_RETURN_TIME : DEFAULT_RETURN_TIME);
  if (minTime && time < minTime) time = minTime;
  if (isPastTime(day, time, now)) time = localHourMinute(now);
  return { iso: `${day}T${time}`, represents: "departure" };
}

const dayFmt = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

export function formatDay(iso: string): string {
  if (!iso) return "";
  const local = toLocalIso(iso);
  if (!local) return "";
  const d = new Date(Date.UTC(Number(local.slice(0, 4)), Number(local.slice(5, 7)) - 1, Number(local.slice(8, 10))));
  if (Number.isNaN(d.getTime())) return "";
  return dayFmt.format(d);
}
