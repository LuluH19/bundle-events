"use client";

import { useCallback, useEffect, useRef } from "react";
import { createSuggestionsShownTracker, type SuggestionsShownTracker } from "@/src/utils/venue-search-analytics";

/**
 * Calls `onShown` once per set of suggestions that stays visible (see
 * `createSuggestionsShownTracker`). Returns `commit`, to call right before a
 * suggestion is picked and on blur: it sends the set on screen, even while
 * loading, so a quick pick or a quick exit is not lost to the delay.
 */
export function useSuggestionsShown(open: boolean, loading: boolean, keys: string[], onShown?: (count: number) => void): () => void {
  const onShownRef = useRef(onShown);
  const trackerRef = useRef<SuggestionsShownTracker | null>(null);
  const shownRef = useRef({ open: false, signature: "", count: 0 });
  const enabled = !!onShown;
  const signature = keys.join("\n");
  const count = keys.length;

  useEffect(() => {
    onShownRef.current = onShown;
  });

  useEffect(() => {
    const tracker = createSuggestionsShownTracker((n) => onShownRef.current?.(n));
    trackerRef.current = tracker;
    return () => {
      tracker.dispose();
      trackerRef.current = null;
    };
  }, []);

  useEffect(() => {
    shownRef.current = { open: enabled && open, signature, count };
    trackerRef.current?.update(enabled && open && !loading, signature, count);
  }, [enabled, open, loading, signature, count]);

  return useCallback(() => {
    const shown = shownRef.current;
    if (shown.open) trackerRef.current?.commit(shown.signature, shown.count);
  }, []);
}
