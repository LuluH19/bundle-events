"use client";

import { Dropdown } from "@/src/components/Dropdown";
import type { EventDateFilterState } from "@/src/hooks/useEventDateFilter";
import { EVENT_DATE_PRESETS, type EventDatePreset } from "@/src/utils/event-dates";

interface EventDateFilterProps {
  filter: EventDateFilterState;
  onPresetChange?: (preset: EventDatePreset) => void;
}

export function EventDateFilter({ filter, onPresetChange }: EventDateFilterProps) {
  return (
    <>
      <Dropdown
        label="Quand"
        value={filter.preset}
        options={EVENT_DATE_PRESETS}
        onChange={(next) => {
          onPresetChange?.(next);
          filter.setPreset(next);
        }}
      />
      {filter.preset === "day" && (
        <input
          type="date"
          aria-label="Jour choisi"
          min={filter.today}
          max={filter.lastDay}
          value={filter.input}
          onChange={(e) => filter.setDay(e.target.value)}
          className="rounded-full bg-white px-3 py-2 text-[13px] font-semibold text-ink ring-1 ring-line transition-colors hover:ring-ink/30"
        />
      )}
    </>
  );
}
