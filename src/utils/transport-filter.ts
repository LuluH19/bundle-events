import type { RouteOption, TransportMode } from "@/src/types";

export const FILTER_MODE_ORDER: TransportMode[] = ["train", "bus", "plane", "car", "walking"];

export interface ModeCount {
  mode: TransportMode;
  count: number;
}

export function modeCounts(options: RouteOption[]): ModeCount[] {
  const counts = new Map<TransportMode, number>();
  options.forEach((o) => counts.set(o.mode, (counts.get(o.mode) ?? 0) + 1));
  return FILTER_MODE_ORDER.filter((m) => counts.has(m)).map((mode) => ({ mode, count: counts.get(mode) ?? 0 }));
}

export function filterByModes(options: RouteOption[], modes: TransportMode[]): RouteOption[] {
  if (!modes.length) return options;
  return options.filter((o) => modes.includes(o.mode));
}

export function toggleMode(modes: TransportMode[], mode: TransportMode, available: TransportMode[]): TransportMode[] {
  const next = modes.includes(mode) ? modes.filter((m) => m !== mode) : [...modes, mode];
  return next.length === available.length ? [] : next;
}
