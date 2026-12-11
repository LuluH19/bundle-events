"use client";

import { useMemo, useState } from "react";
import { localIsoDate } from "@/src/utils/date";
import { eventDatePeriodLabel, eventDateWindow, type EventDatePreset, type EventDateWindow } from "@/src/utils/event-dates";

export interface EventDateFilterState {
  today: string;
  preset: EventDatePreset;
  day: string;
  dateWindow: EventDateWindow | null;
  period: string;
  setPreset: (preset: EventDatePreset) => void;
  setDay: (day: string) => void;
}

export function useEventDateFilter(): EventDateFilterState {
  const [today] = useState(() => localIsoDate(new Date()));
  const [preset, setPresetState] = useState<EventDatePreset>("all");
  const [day, setDay] = useState("");
  const dateWindow = useMemo(() => eventDateWindow(preset, today, day), [preset, today, day]);
  const period = dateWindow ? eventDatePeriodLabel(preset, day) : "";

  const setPreset = (next: EventDatePreset) => {
    if (next === "day" && !day) setDay(today);
    setPresetState(next);
  };

  return { today, preset, day, dateWindow, period, setPreset, setDay };
}
