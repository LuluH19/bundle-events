"use client";

import { Dropdown } from "@/src/components/Dropdown";
import { EventDateFilter } from "@/src/components/EventDateFilter";
import type { EventDateFilterState } from "@/src/hooks/useEventDateFilter";
import { EVENT_CATEGORIES } from "@/src/utils/constants/event-categories";
import type { EventDatePreset } from "@/src/utils/event-dates";

export const ALL_CITIES = "Toutes";
export const ALL_CATEGORIES = { id: "", label: "Tout" };

const CATEGORY_OPTIONS = [ALL_CATEGORIES, ...EVENT_CATEGORIES].map((c) => ({ value: c.id as string, label: c.label }));

interface EventFiltersProps {
  category: string;
  onCategoryChange: (category: string) => void;
  city: string;
  cities: readonly string[];
  onCityChange: (city: string) => void;
  dates: EventDateFilterState;
  onPresetChange?: (preset: EventDatePreset) => void;
  className?: string;
}

export function EventFilters({ category, onCategoryChange, city, cities, onCityChange, dates, onPresetChange, className = "" }: EventFiltersProps) {
  return (
    <div role="group" aria-label="Filtrer les événements" className={`flex flex-wrap items-center gap-2 ${className}`}>
      <Dropdown label="Type" value={category} options={CATEGORY_OPTIONS} onChange={onCategoryChange} />
      <Dropdown
        label="Ville"
        value={city}
        options={[ALL_CITIES, ...cities].map((c) => ({ value: c, label: c }))}
        onChange={onCityChange}
      />
      <EventDateFilter filter={dates} onPresetChange={onPresetChange} />
    </div>
  );
}
