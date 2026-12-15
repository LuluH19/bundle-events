"use client";

import { useEffect, useState } from "react";
import type { FlightInfo, LatLng, RouteOption, RouteSegment, TrainJourney } from "@/src/types";
import { MODE_COLOR, MODE_META, MODE_SHORT, segmentColor } from "@/src/utils/constants/transport";
import { formatDistance, formatDuration, timeOf, spanMinutes } from "@/src/utils/format";
import { formatDay, toLocalIso } from "@/src/utils/date";
import { modeSummary, transferLabel } from "@/src/utils/trip";
import { diffMinutesIso } from "@/src/utils/algorithms/timed-segments";
import { formatTransferPlatforms } from "@/src/utils/sncf-display";
import { fetchStationExit } from "@/src/services/transit";
import { MODE_ICON } from "@/src/components/ui";

const exitCache = new Map<string, string | null>();

function StationExitBadge({ stationCoords, targetCoords }: { stationCoords: LatLng; targetCoords?: LatLng }) {
  const validStation = stationCoords.lat !== 0 || stationCoords.lng !== 0;
  const validTarget = !!targetCoords && (targetCoords.lat !== 0 || targetCoords.lng !== 0);
  const key = validStation
    ? `${stationCoords.lat.toFixed(4)},${stationCoords.lng.toFixed(4)}->${validTarget ? `${targetCoords!.lat.toFixed(4)},${targetCoords!.lng.toFixed(4)}` : ""}`
    : "";

  const [result, setResult] = useState<{ key: string; label: string | null }>();
  const label = result?.key === key ? result.label : exitCache.get(key);

  useEffect(() => {
    if (!key || exitCache.has(key)) return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      lat: String(stationCoords.lat),
      lng: String(stationCoords.lng),
    });
    if (validTarget && targetCoords) {
      params.set("toLat", String(targetCoords.lat));
      params.set("toLng", String(targetCoords.lng));
    }
    fetchStationExit(params, controller.signal)
      .then((found) => {
        exitCache.set(key, found);
        setResult({ key, label: found });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [key, stationCoords.lat, stationCoords.lng, targetCoords, validTarget]);

  if (!label) return null;
  return (
    <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink">
      Sortie conseillée : {label}
    </span>
  );
}

export function ModeBar({ option }: { option: RouteOption }) {
  const width = (seg: RouteSegment) => (Number.isFinite(seg.durationMinutes) ? Math.max(seg.durationMinutes, 1) : 1);
  const total = option.route.segments.reduce((s, seg) => s + width(seg), 0) || 1;
  return (
    <div className="flex h-2 w-full gap-0.5 overflow-hidden rounded" aria-hidden>
      {option.route.segments.map((seg, i) => (
        <span
          key={i}
          className="h-full"
          style={{ flexGrow: width(seg) / total, backgroundColor: segmentColor(seg) }}
        />
      ))}
    </div>
  );
}

export function ModeChip({ mode, label, localMode }: Pick<RouteSegment, "mode" | "label" | "localMode">) {
  const Icon = MODE_ICON[mode];
  return (
    <span
      className="inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold text-white"
      style={{ backgroundColor: segmentColor({ mode, localMode }) }}
    >
      <Icon size={12} className="shrink-0" />
      <span className="min-w-0 break-words">{label || MODE_SHORT[mode]}</span>
    </span>
  );
}

export function LegFacts({
  option,
  journey,
  departureTime,
  arrivalTime,
  departureDate,
  totalWaitMinutes,
}: {
  option: RouteOption;
  journey?: TrainJourney;
  departureTime?: string;
  arrivalTime?: string;
  departureDate?: string;
  /** Waits of the timed segments, airport margins included, when they are known. */
  totalWaitMinutes?: number;
}) {
  const dep = toLocalIso(departureTime) ?? toLocalIso(journey?.departureAt) ?? undefined;
  const arr = toLocalIso(arrivalTime) ?? toLocalIso(journey?.arrivalAt) ?? undefined;
  const waitMinutes = totalWaitMinutes ??
    (journey?.trains?.reduce((acc, t) => acc + (t.waitTimeAfterMinutes || 0), 0) ?? 0) +
    option.route.segments.reduce((sum, s) => sum + (s.waitTimeMinutes ?? 0), 0);

  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline gap-2 font-mono text-[22px] font-bold tabular-nums tracking-tight text-ink">
        {dep && arr ? (
          <>
            {timeOf(dep)} <span className="text-[15px] text-slate-400">→</span> {timeOf(arr)}
          </>
        ) : (
          formatDuration(option.durationMin)
        )}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[13px] text-slate-500">
        {dep && (
          <span className="font-semibold text-ink">
            Départ le {formatDay(departureDate || dep)} à {timeOf(dep)}
          </span>
        )}
        <span className={dep ? "text-slate-600" : "font-semibold text-ink"}>{modeSummary(option)}</span>
        {dep && arr && <span>{formatDuration(spanMinutes(dep, arr) ?? option.durationMin)}</span>}
        <span>
          {transferLabel(option)}
          {waitMinutes > 0 && ` (${formatDuration(waitMinutes)} d'attente)`}
        </span>
        <span>CO₂ {MODE_META[option.mode].co2.toLowerCase()}</span>
      </div>
      <ModeBar option={option} />
      {option.route.segments.some(s => s.localMode) && (
        <span className="text-[12px] text-slate-500">Horaires locaux indicatifs · tickets d’accès non inclus.</span>
      )}
    </div>
  );
}

export function SegmentList({
  option,
  flights,
  segments: customSegments,
}: {
  option: RouteOption;
  flights?: FlightInfo[];
  segments?: RouteSegment[];
}) {
  const segments = customSegments || option.route.segments;
  return (
    <ol className="grid">
      {segments.map((seg, i) => {
        const next = segments[i + 1];
        const isChange =
          (!!next && seg.waitTimeMinutes != null && seg.waitTimeMinutes > 0) ||
          (!!next && (!seg.access || seg.localMode) && (!next.access || next.localMode) && seg.mode !== "walking" && next.mode !== "walking" && seg.mode !== "car" && next.mode !== "car");
        const label =
          seg.label ||
          (seg.mode === "plane" && flights?.[0] ? `${flights[0].airline} ${flights[0].flightNumber}` : undefined);
        const walk = seg.mode === "walking";
        const waitTime = seg.waitTimeMinutes;
        const transferPlatforms = isChange ? formatTransferPlatforms(seg.arrivalPlatform, next?.departurePlatform) : null;
        return (
          <li key={i} className="grid grid-cols-[18px_minmax(0,1fr)] gap-3">
            <span className="relative flex justify-center">
              <span
                className="relative z-10 mt-1 h-3 w-3 rounded-full border-[3px] bg-white"
                style={{ borderColor: segmentColor(seg) }}
              />
              {i < segments.length - 1 && (
                <span
                  className="absolute top-4 -bottom-1"
                  style={
                    walk
                      ? { width: 3, backgroundImage: `repeating-linear-gradient(${MODE_COLOR.walking} 0 3px, transparent 3px 6px)` }
                      : { width: 4, borderRadius: 2, backgroundColor: segmentColor(seg) }
                  }
                />
              )}
            </span>
            <span className="grid min-w-0 gap-1 pb-3">
              <span className="flex min-w-0 flex-col items-start gap-1 text-[13px] font-semibold text-ink">
                <ModeChip mode={seg.mode} label={label} localMode={seg.localMode} />
                <span className="min-w-0 max-w-full break-words">
                  {seg.from.name} → {seg.to.name}
                </span>
              </span>
              <div className="flex flex-wrap items-center gap-x-2 text-[12px] text-slate-500">
                {timeOf(seg.departureTime) && timeOf(seg.arrivalTime) && (
                  <span className="font-mono font-bold tabular-nums text-ink">
                    {timeOf(seg.departureTime)} → {timeOf(seg.arrivalTime)}
                  </span>
                )}
                <span>
                  {formatDuration(seg.durationMinutes)} · {formatDistance(seg.distanceKm)}
                </span>
                {seg.departurePlatform && (
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink">
                    Voie {seg.departurePlatform}
                  </span>
                )}
              </div>
              {isChange && (
                <span className="mt-1 flex flex-wrap items-center gap-1.5 rounded-lg bg-billet-soft px-2.5 py-1.5 text-[12px] font-semibold text-ink">
                  <span>{walk || seg.mode === "car" ? "Attente à" : "Changement à"} {seg.to.name}</span>
                  {waitTime != null && waitTime > 0 && (
                    <span className="font-mono text-slate-600">· {formatDuration(waitTime)} d&apos;attente</span>
                  )}
                  {transferPlatforms && (
                    <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11px] font-bold text-ink">
                      {transferPlatforms}
                    </span>
                  )}
                  {seg.mode === "train" && (
                    <StationExitBadge stationCoords={seg.to.coords} targetCoords={next?.to.coords} />
                  )}
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function TrainTimes({ journeys }: { journeys: TrainJourney[] }) {
  const j = journeys[0];
  if (!j) return null;
  return (
    <div className="rounded-xl bg-page p-3">
      <p className="text-[12px] font-semibold text-slate-500">Horaires SNCF pour ce jour</p>
      <ul className="mt-1.5 grid gap-2 text-[13px]">
        {j.trains.map((t, i) => {
          const next = j.trains[i + 1];
          const waitTime =
            t.waitTimeAfterMinutes ??
            (next?.departureTime && t.arrivalTime
              ? Math.max(0, diffMinutesIso(t.arrivalTime, next.departureTime))
              : undefined);

          const transferPlatforms = formatTransferPlatforms(t.arrivalPlatform, next?.departurePlatform);

          return (
            <li key={i} className="grid gap-1">
              <div className="flex flex-wrap items-center gap-x-2">
                {timeOf(t.departureTime) && timeOf(t.arrivalTime) && (
                  <span className="font-mono font-bold tabular-nums text-ink">
                    {timeOf(t.departureTime)} → {timeOf(t.arrivalTime)}
                  </span>
                )}
                <span className="text-slate-600">
                  {t.name} {t.number} · {t.departureStation} → {t.arrivalStation}
                </span>
                {t.departurePlatform && (
                  <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink ring-1 ring-line">
                    Voie {t.departurePlatform}
                  </span>
                )}
              </div>
              {waitTime != null && waitTime > 0 && (
                <span className="flex w-fit flex-wrap items-center gap-1.5 rounded-md bg-billet-soft px-2 py-0.5 text-[11px] font-semibold text-ink">
                  <span>
                    Correspondance à {t.arrivalStation} · {formatDuration(waitTime)} d&apos;attente
                  </span>
                  {transferPlatforms && (
                    <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11px] font-bold text-ink">
                      {transferPlatforms}
                    </span>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
