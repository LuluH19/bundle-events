"use client";

import { useMemo, useState } from "react";
import { captureEvent } from "@/src/lib/consent";
import type { RouteOption, TransportMode, TripPreference } from "@/src/types";
import { optionBadges } from "@/src/utils/algorithms/recommend";
import { formatDuration } from "@/src/utils/format";
import { MODE_META } from "@/src/utils/constants/transport";
import { modeSummary, transferLabel } from "@/src/utils/trip";
import { ModeBar } from "@/src/components/trip/Leg";
import { PriceTag } from "@/src/components/trip/PriceTag";
import { ModeFilter } from "@/src/components/trip/ModeFilter";
import { filterByModes, modeCounts, toggleMode } from "@/src/utils/transport-filter";

export const PREFERENCE_LABEL: Record<TripPreference, string> = {
  fast: "Le plus rapide",
  cheap: "Le moins cher",
  green: "Le plus vert",
};

interface OptionListProps {
  direction: "outbound" | "return";
  options: RouteOption[];
  selectedId: string | null;
  loading: boolean;
  pricesLoading?: boolean;
  onSelect: (id: string) => void;
}

export function OptionList({ direction, options, selectedId, loading, pricesLoading, onSelect }: OptionListProps) {
  const badges = useMemo(() => optionBadges(options), [options]);
  const [modes, setModes] = useState<TransportMode[]>([]);
  const counts = useMemo(() => modeCounts(options), [options]);
  const active = modes.filter((m) => counts.some((c) => c.mode === m));
  const visible = filterByModes(options, active);

  const applyModes = (next: TransportMode[]) => {
    captureEvent("transport_filter_changed", {
      direction,
      modes: next.length ? next : ["all"],
      results: filterByModes(options, next).length,
    });
    setModes(next);
  };

  if (loading) {
    return (
      <div className="grid gap-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-2xl bg-mist" />
        ))}
      </div>
    );
  }

  if (!options.length) {
    return (
      <p className="rounded-2xl bg-mist p-4 text-[14px] text-slate-500">
        Aucun trajet trouvé pour ce parcours. Vérifie le point de départ ou essaie une autre date.
      </p>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3">
      {counts.length > 1 && (
        <ModeFilter
          counts={counts}
          total={options.length}
          active={active}
          onToggle={(m) => applyModes(toggleMode(active, m, counts.map((c) => c.mode)))}
          onReset={() => applyModes([])}
        />
      )}
      <p aria-live="polite" className="sr-only">
        {`${visible.length} trajet${visible.length > 1 ? "s" : ""} affiché${visible.length > 1 ? "s" : ""}`}
      </p>
      {visible.map((o) => {
        const selected = o.id === selectedId;
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => onSelect(o.id)}
            aria-pressed={selected}
            className={`grid grid-cols-1 gap-2 rounded-2xl bg-white p-4 text-left ring-inset transition-shadow ${
              selected ? "ring-2 ring-ink" : "ring-1 ring-line hover:ring-ink/40"
            }`}
          >
            <span className="flex items-start justify-between gap-3">
              <span className="flex flex-wrap gap-1.5">
                {(badges[o.id] ?? []).map((b) => (
                  <span key={b} className="rounded-md bg-nuit-doux px-1.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink">
                    {PREFERENCE_LABEL[b]}
                  </span>
                ))}
                {!badges[o.id] && <span className="text-[13px] font-semibold text-ink">{modeSummary(o)}</span>}
              </span>
              <PriceTag option={o} loading={pricesLoading} className="text-right" />
            </span>
            <span className="font-mono text-[20px] font-bold tabular-nums text-ink">{formatDuration(o.durationMin)}</span>
            <span className="flex flex-wrap gap-x-3 text-[13px] text-slate-500">
              {badges[o.id] && <span className="font-semibold text-ink">{modeSummary(o)}</span>}
              <span>{transferLabel(o)}</span>
              <span>CO₂ {MODE_META[o.mode].co2.toLowerCase()}</span>
            </span>
            <ModeBar option={o} />
          </button>
        );
      })}
    </div>
  );
}
