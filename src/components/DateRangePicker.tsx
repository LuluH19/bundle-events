"use client";

import { useMemo, useState } from "react";
import { Sheet } from "@/src/components/Sheet";
import { DEFAULT_OUTBOUND_TIME, DEFAULT_RETURN_TIME, dateOnly, formatDay, isPastTime, localHourMinute, localIsoDate } from "@/src/utils/date";
import { outboundDefaultChip, pickerApplyLabel, pickerSummary, returnDefaultChip } from "@/src/utils/date-picker";

export interface DateSelection {
  checkin: string;
  checkout: string;
  arriveBy: string;
  leaveAfter: string;
}

interface DateRangePickerProps {
  open: boolean;
  onClose: () => void;
  roundTrip: boolean;
  onRoundTripChange?: (roundTrip: boolean) => void;
  value: DateSelection;
  onApply: (value: DateSelection) => void;
  eventDates?: string[];
  anchor?: HTMLElement | null;
}

const DOW = ["L", "M", "M", "J", "V", "S", "D"];
const ARRIVE_SLOTS = ["12:00", "14:00", "16:00", "18:00", "19:30"];
const LEAVE_SLOTS = ["08:00", "10:00", "12:00", "15:00", "18:00", "23:00"];
const DAY_LABEL_FMT = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long" });
const MONTH_LABEL_FMT = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" });

function monthKey(iso: string) {
  return iso.slice(0, 7);
}

function shiftMonth(key: string, delta: number) {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(key: string) {
  const [y, m] = key.split("-").map(Number);
  const label = MONTH_LABEL_FMT.format(new Date(y, m - 1, 1));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function DateRangePicker(props: DateRangePickerProps) {
  const { open } = props;
  if (!open) return null;
  return <DateRangePickerPanel {...props} />;
}

function DateRangePickerPanel({ onClose, roundTrip: initialRoundTrip, onRoundTripChange, value, onApply, eventDates = [], anchor = null }: DateRangePickerProps) {
  const now = useMemo(() => new Date(), []);
  const today = localIsoDate(now);
  const nowTime = localHourMinute(now);

  const canSwitch = !!onRoundTripChange;
  const picksReturn = canSwitch || initialRoundTrip;
  const [from, setFrom] = useState(dateOnly(value.checkin));
  const [to, setTo] = useState(picksReturn ? dateOnly(value.checkout) : "");
  const roundTrip = canSwitch ? !!to : initialRoundTrip;
  const pickingReturn = picksReturn && !!from && !to;
  const [hovered, setHovered] = useState("");
  const [arriveBy, setArriveBy] = useState(value.arriveBy);
  const [leaveAfter, setLeaveAfter] = useState(value.leaveAfter);
  const firstEventDay = eventDates.find((d) => d >= today);
  const [month, setMonth] = useState(monthKey(from || firstEventDay || today));

  const sameDay = !!from && from === to;
  const arrivePast = !!from && !!arriveBy && isPastTime(from, arriveBy, now);
  const leaveMin = sameDay && arriveBy ? arriveBy : "";
  const leaveInvalid = !!leaveAfter && !!leaveMin && leaveAfter <= leaveMin;
  const fromToday = from === today;

  const pick = (iso: string) => {
    if (pickingReturn && iso >= from) {
      setTo(iso);
    } else {
      setFrom(iso);
      setTo("");
      setLeaveAfter("");
    }
    if (iso === today && arriveBy && arriveBy <= nowTime) setArriveBy("");
  };

  const cells = useMemo(() => {
    const [y, m] = month.split("-").map(Number);
    const first = new Date(y, m - 1, 1);
    const offset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(y, m, 0).getDate();
    const list: Array<{ iso: string; day: number; label: string } | null> = Array(offset).fill(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(y, m - 1, d);
      list.push({
        iso: localIsoDate(date),
        day: d,
        label: DAY_LABEL_FMT.format(date),
      });
    }
    return list;
  }, [month]);

  const eventDateSet = useMemo(() => new Set(eventDates), [eventDates]);

  const missingReturn = !canSwitch && initialRoundTrip && !to;
  const canApply = !!from && !missingReturn && !arrivePast && !leaveInvalid;

  const apply = () => {
    if (!canApply) return;
    if (roundTrip !== initialRoundTrip) onRoundTripChange?.(roundTrip);
    onApply({
      checkin: from,
      checkout: roundTrip ? to : "",
      arriveBy,
      leaveAfter: roundTrip ? leaveAfter : "",
    });
    onClose();
  };

  const pickerState = { from, to, arriveBy, leaveAfter, roundTrip, picksReturn, today };
  const summary = pickerSummary(pickerState);

  const previewEnd = pickingReturn && hovered && hovered >= from ? hovered : "";
  const rangeEnd = to || previewEnd;

  const arriveHelp = !arriveBy
    ? fromToday
      ? `On cherche les départs à partir de maintenant (${nowTime}). Choisis une heure si tu dois arriver avant.`
      : `On cherche les départs dès ${DEFAULT_OUTBOUND_TIME}. Choisis une heure si tu dois arriver avant.`
    : arrivePast
      ? `${arriveBy} est déjà passé aujourd'hui : choisis une heure après ${nowTime}, ou « ${outboundDefaultChip(from, today)} ».`
      : `On cherche les trajets qui arrivent avant ${arriveBy}.${fromToday ? " S'il est trop tard, on te propose le premier départ possible." : ""}`;

  const leaveHelp = sameDay
    ? `Retour le même jour : il part au plus tôt après ton arrivée${arriveBy ? ` (${arriveBy})` : ""}. Pas d'hôtel proposé, tu pourras en ajouter un si tu veux.`
    : leaveAfter
      ? `On cherche les retours qui partent après ${leaveAfter}.`
      : `On propose le premier retour après ${DEFAULT_RETURN_TIME}, l'heure habituelle de départ des hôtels.`;

  const chip = (active: boolean, disabled: boolean) =>
    `shrink-0 rounded-full px-3.5 py-2 text-[13px] font-semibold ring-1 ring-inset transition-colors ${
      active ? "bg-nuit text-white ring-nuit" : "bg-white text-ink ring-line hover:bg-mist"
    } ${disabled ? "opacity-40 line-through" : ""}`;

  return (
    <Sheet
      open
      title={picksReturn ? "Tes dates" : "Ta date"}
      onClose={onClose}
      variant="modal"
      wide
      anchor={anchor}
      footer={
        <div className="grid gap-3 md:flex md:items-center md:justify-between md:gap-4">
          <p className="text-[13px] font-semibold text-ink">
            {summary || "Aucune date choisie"}
          </p>
          <button
            type="button"
            onClick={apply}
            disabled={!canApply}
            className="flex h-12 w-full shrink-0 items-center justify-center rounded-xl bg-billet px-8 text-[16px] font-bold text-white transition-colors hover:bg-billet-600 disabled:opacity-45 md:w-auto"
          >
            {pickerApplyLabel(pickerState, missingReturn)}
          </button>
        </div>
      }
    >
      <div className="md:grid md:grid-cols-2 md:gap-6">
        <div>
          <p className="text-[14px] text-slate-600" aria-live="polite">
            {!from ? (
              picksReturn ? (
                <>Touche le jour de l&apos;aller, puis celui du retour.</>
              ) : (
                <>Touche le jour de l&apos;aller.</>
              )
            ) : pickingReturn ? (
              <>
                Aller <strong className="text-ink">{formatDay(from)}</strong> · touche le jour du retour
                {canSwitch ? " (le dernier jour d'un festival, par exemple), ou valide sans retour" : ""}
              </>
            ) : to ? (
              <>
                Aller <strong className="text-ink">{formatDay(from)}</strong> · retour <strong className="text-ink">{formatDay(to)}</strong>
                {sameDay ? " (dans la journée)" : ""} · touche une autre date pour recommencer
              </>
            ) : (
              <>
                Aller <strong className="text-ink">{formatDay(from)}</strong>
              </>
            )}
          </p>

          <div className="mt-3 rounded-2xl bg-white p-3 ring-1 ring-line">
            <div className="mb-2 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setMonth(shiftMonth(month, -1))}
                disabled={month <= monthKey(today)}
                aria-label="Mois précédent"
                className="flex h-9 w-9 items-center justify-center rounded-full ring-1 ring-line disabled:opacity-35"
              >
                ‹
              </button>
              <span className="text-[15px] font-bold text-ink">{monthLabel(month)}</span>
              <button
                type="button"
                onClick={() => setMonth(shiftMonth(month, 1))}
                aria-label="Mois suivant"
                className="flex h-9 w-9 items-center justify-center rounded-full ring-1 ring-line"
              >
                ›
              </button>
            </div>
            <div className="grid grid-cols-7 gap-y-0.5 text-center" onMouseLeave={() => setHovered("")}>
              {DOW.map((d, i) => (
                <span key={i} className="font-mono text-[11px] font-bold leading-8 text-slate-500">
                  {d}
                </span>
              ))}
              {cells.map((cell, i) => {
                if (!cell) return <span key={`e${i}`} />;
                const { iso, day, label } = cell;
                const past = iso < today;
                const isStart = iso === from;
                const isEnd = !!rangeEnd && iso === rangeEnd;
                const isReturn = !!to && iso === to;
                const selected = isStart || isReturn;
                const preview = !to && isEnd && !isStart;
                const inRange = !!from && !!rangeEnd && iso > from && iso < rangeEnd;
                const band = !!from && !!rangeEnd && from !== rangeEnd && (inRange || isStart || isEnd);
                const isToday = iso === today;
                const hasEvent = eventDateSet.has(iso);
                return (
                  <div key={iso} className="relative">
                    {band && (
                      <span
                        aria-hidden
                        className={`absolute inset-y-0 ${isStart ? "left-1/2 right-0" : isEnd ? "left-0 right-1/2" : "inset-x-0"} ${
                          to ? "bg-billet-soft" : "bg-billet-soft/60"
                        }`}
                      />
                    )}
                    <button
                      type="button"
                      disabled={past}
                      onClick={() => pick(iso)}
                      onMouseEnter={() => setHovered(iso)}
                      onFocus={() => setHovered(iso)}
                      aria-pressed={selected}
                      aria-label={`${label}${isToday ? ", aujourd'hui" : ""}${past ? ", passé" : ""}${isStart ? ", aller" : ""}${isReturn ? ", retour" : ""}`}
                      className={`relative aspect-square w-full min-w-0 rounded-full md:mx-auto md:aspect-auto md:h-10 md:w-10 text-[14px] font-semibold tabular-nums transition-colors disabled:cursor-not-allowed disabled:text-line disabled:line-through ${
                        selected
                          ? "bg-billet text-white"
                          : preview
                            ? "bg-white text-billet ring-2 ring-inset ring-billet"
                            : inRange
                              ? "text-ink"
                              : "text-ink hover:bg-mist"
                      } ${isToday && !selected && !preview ? "ring-[1.5px] ring-inset ring-ink" : ""}`}
                    >
                      {day}
                      {hasEvent && (
                        <span className={`absolute bottom-1 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full ${selected ? "bg-white" : "bg-billet"}`} />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
            {eventDates.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-slate-500">
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-billet" /> Date de l&apos;événement
                </span>
              </div>
            )}
          </div>
        </div>

        <div>
          <div className="mt-5 grid gap-2 md:mt-0">
            <label htmlFor="arrive-by" className="text-[15px] font-bold text-ink">
              Aller · arriver avant
            </label>
            <input
              id="arrive-by"
              type="time"
              step={1800}
              value={arriveBy}
              min={fromToday ? nowTime : undefined}
              onChange={(e) => setArriveBy(e.target.value)}
              className="rounded-xl bg-white px-3 py-2.5 font-mono text-[16px] font-bold text-ink ring-1 ring-line outline-none focus:ring-2 focus:ring-train"
            />
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto md:flex-wrap md:overflow-visible">
              {ARRIVE_SLOTS.map((t) => {
                const disabled = fromToday && t <= nowTime;
                return (
                  <button key={t} type="button" disabled={disabled} onClick={() => setArriveBy(t)} className={chip(arriveBy === t, disabled)}>
                    {t}
                  </button>
                );
              })}
              <button type="button" onClick={() => setArriveBy("")} className={chip(!arriveBy, false)}>
                {outboundDefaultChip(from, today)}
              </button>
            </div>
            <p className={`text-[13px] ${arrivePast ? "font-semibold text-billet" : "text-slate-500"}`}>{arriveHelp}</p>
          </div>

          {roundTrip && !missingReturn && (
            <div className="mt-5 grid gap-2">
              <label htmlFor="leave-after" className="text-[15px] font-bold text-ink">
                Retour · partir après
              </label>
              <input
                id="leave-after"
                type="time"
                step={1800}
                value={leaveAfter}
                min={leaveMin || undefined}
                onChange={(e) => setLeaveAfter(e.target.value)}
                className="rounded-xl bg-white px-3 py-2.5 font-mono text-[16px] font-bold text-ink ring-1 ring-line outline-none focus:ring-2 focus:ring-train"
              />
              <div className="no-scrollbar flex gap-1.5 overflow-x-auto md:flex-wrap md:overflow-visible">
                {LEAVE_SLOTS.map((t) => {
                  const disabled = !!leaveMin && t <= leaveMin;
                  return (
                    <button key={t} type="button" disabled={disabled} onClick={() => setLeaveAfter(t)} className={chip(leaveAfter === t, disabled)}>
                      {t}
                    </button>
                  );
                })}
                <button type="button" onClick={() => setLeaveAfter("")} className={chip(!leaveAfter, false)}>
                  {returnDefaultChip(sameDay, arriveBy)}
                </button>
              </div>
              <p className={`text-[13px] ${leaveInvalid ? "font-semibold text-billet" : "text-slate-500"}`}>
                {leaveInvalid ? `Le retour doit partir après ton arrivée (${leaveMin}).` : leaveHelp}
              </p>
            </div>
          )}
        </div>
      </div>
    </Sheet>
  );
}
