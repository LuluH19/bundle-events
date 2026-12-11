"use client";

import { useMemo, useState } from "react";
import { addDaysIso, parisIsoDate } from "@/src/utils/date";
import { eventDatePeriodLabel, eventDateWindow, isIsoDate, MAX_DATE_HORIZON_DAYS, type EventDatePreset, type EventDateWindow } from "@/src/utils/event-dates";

export interface EventDateFilterState {
  today: string;
  lastDay: string;
  preset: EventDatePreset;
  day: string;
  input: string;
  dateWindow: EventDateWindow | null;
  period: string;
  setPreset: (preset: EventDatePreset) => void;
  setDay: (day: string) => void;
}

export function useEventDateFilter(): EventDateFilterState {
  const [today] = useState(() => parisIsoDate(new Date().toISOString()) ?? new Date().toISOString().slice(0, 10));
  const lastDay = addDaysIso(today, MAX_DATE_HORIZON_DAYS);
  const [preset, setPresetState] = useState<EventDatePreset>("all");
  const [day, setDayState] = useState("");
  const [input, setInput] = useState("");
  const dateWindow = useMemo(() => eventDateWindow(preset, today, day), [preset, today, day]);
  const period = dateWindow ? eventDatePeriodLabel(preset, day) : "";

  const setDay = (next: string) => {
    setInput(next);
    if (isIsoDate(next) && next >= today && next <= lastDay) setDayState(next);
  };

  const setPreset = (next: EventDatePreset) => {
    if (next === "day") {
      if (!day) setDayState(today);
      setInput(day || today);
    }
    setPresetState(next);
  };

  return { today, lastDay, preset, day, input, dateWindow, period, setPreset, setDay };
}
