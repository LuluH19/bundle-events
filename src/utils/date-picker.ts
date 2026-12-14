import { DEFAULT_DAY_TRIP_RETURN_TIME, DEFAULT_OUTBOUND_TIME, DEFAULT_RETURN_TIME, formatDay } from "@/src/utils/date";

export interface PickerState {
  from: string;
  to: string;
  arriveBy: string;
  leaveAfter: string;
  roundTrip: boolean;
  picksReturn: boolean;
  today: string;
}

export function outboundDefaultChip(from: string, today: string): string {
  return from === today ? "Dès maintenant" : `Dès ${DEFAULT_OUTBOUND_TIME}`;
}

export function returnDefaultTime(sameDay: boolean, arriveBy: string): string {
  if (!sameDay) return DEFAULT_RETURN_TIME;
  return arriveBy && arriveBy > DEFAULT_DAY_TRIP_RETURN_TIME ? arriveBy : DEFAULT_DAY_TRIP_RETURN_TIME;
}

export function returnDefaultChip(sameDay: boolean, arriveBy: string): string {
  return `Dès ${returnDefaultTime(sameDay, arriveBy)}`;
}

export function pickerApplyLabel(s: PickerState, missingReturn: boolean): string {
  if (!s.from) return s.picksReturn ? "Choisis tes dates" : "Choisis ta date";
  if (missingReturn) return "Choisis le jour du retour";
  return "Valider";
}

export function pickerSummary(s: PickerState): string {
  if (!s.from) return "";
  const sameDay = !!s.to && s.to === s.from;
  const outboundTime = s.arriveBy ? `arrivée avant ${s.arriveBy}` : s.from === s.today ? "départ dès maintenant" : `départ dès ${DEFAULT_OUTBOUND_TIME}`;
  const outbound = `Aller ${formatDay(s.from)} · ${outboundTime}`;
  if (!s.roundTrip) return `${outbound} · sans retour`;
  if (!s.to) return outbound;
  const returnTime = `départ dès ${s.leaveAfter || returnDefaultTime(sameDay, s.arriveBy)}`;
  return `${outbound} · retour ${sameDay ? "le même jour" : formatDay(s.to)} · ${returnTime}`;
}

export interface AnchorRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface PopoverPlacement {
  top: number;
  left: number;
  maxHeight: number;
}

export function popoverPlacement(
  anchor: AnchorRect,
  viewport: { width: number; height: number },
  panel: { width: number; height: number },
  gap = 8,
  margin = 8
): PopoverPlacement {
  const maxLeft = Math.max(margin, viewport.width - panel.width - margin);
  const left = Math.min(Math.max(anchor.right - panel.width, margin), maxLeft);
  const below = viewport.height - anchor.bottom - gap - margin;
  const above = anchor.top - gap - margin;
  if (panel.height <= below) return { top: anchor.bottom + gap, left, maxHeight: below };
  if (panel.height <= above) return { top: anchor.top - gap - panel.height, left, maxHeight: above };
  return { top: margin, left, maxHeight: viewport.height - 2 * margin };
}
