"use client";

import { useState } from "react";
import type { MissingContext, MissingField, SearchTarget } from "@/src/types";
import { missingNotice, missingTargets, pendingTargets } from "@/src/utils/missing-fields";

/**
 * Explains why « Voir mon voyage » cannot go yet (issue #190).
 * `prompt()` flags every missing field and focuses the first one; a field
 * drops out of the message and the highlight as soon as it is filled, and
 * nothing shows again until the next blocked submit.
 */
export function useMissingFieldsPrompt(missing: MissingField[], context: MissingContext) {
  const [flagged, setFlagged] = useState<SearchTarget[]>([]);
  const highlighted = pendingTargets(flagged, missing);
  // Forget a field once filled, so clearing it later does not bring the message back.
  if (highlighted.length < flagged.length) setFlagged(highlighted);

  const prompt = () => {
    const targets = missingTargets(missing);
    if (!targets.length) return;
    setFlagged(targets);
    const el = document.getElementById(targets[0]);
    if (!el) return;
    // Already focused (Échap closed the list, then Entrée): blur first so onFocus reopens the suggestions.
    if (document.activeElement === el) el.blur();
    el.focus();
  };

  return { highlighted, message: missingNotice(highlighted, missing, context), prompt };
}
