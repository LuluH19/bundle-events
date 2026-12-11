import { addDaysIso } from "@/src/utils/date";

export type EventDatePreset = "all" | "today" | "weekend" | "week" | "month" | "day";

export interface EventDateWindow {
  from: string;
  to: string;
}

export const MAX_DATE_WINDOW_DAYS = 62;
export const MAX_DATE_HORIZON_DAYS = 400;

export const EVENT_DATE_PRESETS: { value: EventDatePreset; label: string }[] = [
  { value: "all", label: "Toutes les dates" },
  { value: "today", label: "Aujourd'hui" },
  { value: "weekend", label: "Ce week-end" },
  { value: "week", label: "Cette semaine" },
  { value: "month", label: "Ce mois-ci" },
  { value: "day", label: "Choisir un jour" },
];

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function utcDay(iso: string): Date | null {
  const m = ISO_DATE.exec(iso);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d ? date : null;
}

export function isIsoDate(value: string | null | undefined): value is string {
  return !!value && utcDay(value) !== null;
}

function daysBetween(from: string, to: string): number {
  return Math.round(((utcDay(to)?.getTime() ?? 0) - (utcDay(from)?.getTime() ?? 0)) / 86400000);
}

export function eventDateWindow(preset: EventDatePreset, today: string, day?: string): EventDateWindow | null {
  const start = utcDay(today);
  if (!start || preset === "all") return null;
  const weekday = start.getUTCDay();
  const untilSunday = (7 - weekday) % 7;
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "weekend":
      if (weekday === 0) return { from: today, to: today };
      if (weekday === 6) return { from: today, to: addDaysIso(today, 1) };
      return { from: addDaysIso(today, 6 - weekday), to: addDaysIso(today, 7 - weekday) };
    case "week":
      return { from: today, to: addDaysIso(today, untilSunday) };
    case "month": {
      const last = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
      return { from: today, to: last.toISOString().slice(0, 10) };
    }
    case "day":
      return isIsoDate(day) && day >= today ? { from: day, to: day } : null;
  }
}

export function isInDateWindow(v: { startDate?: string; endDate?: string }, w: EventDateWindow | null): boolean {
  if (!w) return true;
  const start = v.startDate?.slice(0, 10);
  if (!start) return false;
  const rawEnd = v.endDate?.slice(0, 10);
  const end = rawEnd && rawEnd >= start ? rawEnd : start;
  return start <= w.to && end >= w.from;
}

export function parseDateWindow(from: string | null, to: string | null): EventDateWindow | null {
  if (!isIsoDate(from) || !isIsoDate(to) || from > to) return null;
  return daysBetween(from, to) < MAX_DATE_WINDOW_DAYS ? { from, to } : null;
}

export function isWithinHorizon(w: EventDateWindow, today: string): boolean {
  return w.from >= addDaysIso(today, -1) && w.to <= addDaysIso(today, MAX_DATE_HORIZON_DAYS);
}

const DAY_LABEL = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

export function eventDatePeriodLabel(preset: EventDatePreset, day?: string): string {
  switch (preset) {
    case "today":
      return "aujourd'hui";
    case "weekend":
      return "ce week-end";
    case "week":
      return "cette semaine";
    case "month":
      return "ce mois-ci";
    case "day": {
      const date = day ? utcDay(day) : null;
      return date ? `le ${DAY_LABEL.format(date)}` : "";
    }
    default:
      return "";
  }
}

export function isDatedEvent(v: { startDate?: string; endDate?: string }, maxSpanDays: number): boolean {
  const start = v.startDate?.slice(0, 10);
  if (!isIsoDate(start)) return false;
  const end = v.endDate?.slice(0, 10);
  if (!isIsoDate(end) || end < start) return true;
  return daysBetween(start, end) <= maxSpanDays;
}
