"use client";

import { useMemo, useState } from "react";
import { parisIsoDate } from "@/src/utils/date";
import { eventDatePeriodLabel, eventDateWindow, isIsoDate, type EventDatePreset, type EventDateWindow } from "@/src/utils/event-dates";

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
  const [today] = useState(() => parisIsoDate(new Date().toISOString()) ?? new Date().toISOString().slice(0, 10));
  const [preset, setPresetState] = useState<EventDatePreset>("all");
  const [day, setDayState] = useState("");
  const dateWindow = useMemo(() => eventDateWindow(preset, today, day), [preset, today, day]);
  const period = dateWindow ? eventDatePeriodLabel(preset, day) : "";

  const setDay = (next: string) => {
    if (isIsoDate(next) && next >= today) setDayState(next);
  };

  const setPreset = (next: EventDatePreset) => {
    if (next === "day" && !day) setDayState(today);
    setPresetState(next);
  };

  return { today, preset, day, dateWindow, period, setPreset, setDay };
}
