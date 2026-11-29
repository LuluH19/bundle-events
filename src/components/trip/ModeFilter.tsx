"use client";

import type { TransportMode } from "@/src/types";
import type { ModeCount } from "@/src/utils/transport-filter";
import { MODE_COLOR, MODE_SHORT } from "@/src/utils/constants/transport";
import { MODE_ICON } from "@/src/components/ui";

interface ModeFilterProps {
  counts: ModeCount[];
  total: number;
  active: TransportMode[];
  onToggle: (mode: TransportMode) => void;
  onReset: () => void;
}

const chipClass = (on: boolean) =>
  `flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-[14px] font-semibold ring-1 ring-inset transition-colors ${
    on ? "bg-nuit text-white ring-nuit" : "bg-white text-ink ring-line hover:bg-mist"
  }`;

const countClass = (on: boolean) => `font-mono text-[12px] tabular-nums ${on ? "text-white/80" : "text-slate-500"}`;

export function ModeFilter({ counts, total, active, onToggle, onReset }: ModeFilterProps) {
  const all = active.length === 0;
  return (
    <div role="group" aria-label="Filtrer par transport" className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
      <button type="button" aria-pressed={all} onClick={onReset} className={chipClass(all)}>
        Tous <span className={countClass(all)}>{total}</span>
      </button>
      {counts.map(({ mode, count }) => {
        const on = active.includes(mode);
        const Icon = MODE_ICON[mode];
        return (
          <button key={mode} type="button" aria-pressed={on} onClick={() => onToggle(mode)} className={chipClass(on)}>
            <span style={on ? undefined : { color: MODE_COLOR[mode] }} className="flex">
              <Icon size={16} />
            </span>
            {MODE_SHORT[mode]}
            <span className={countClass(on)}>{count}</span>
          </button>
        );
      })}
    </div>
  );
}
