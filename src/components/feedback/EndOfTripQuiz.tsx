"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Sheet } from "@/src/components/Sheet";
import { feedbackConfig } from "@/src/config/feedback";
import { IconExternal } from "@/src/components/ui";
import { markQuizSeen, quizSeen, trackQuizOpened } from "@/src/components/feedback/quiz";
import { getConsent, subscribeConsent } from "@/src/lib/consent";

export function EndOfTripQuiz() {
  const [open, setOpen] = useState(false);
  const consentChosen = useSyncExternalStore(subscribeConsent, () => getConsent() !== null, () => false);

  useEffect(() => {
    if (!consentChosen || quizSeen()) return;
    const t = setTimeout(() => setOpen(true), feedbackConfig.endPopupDelayMs);
    return () => clearTimeout(t);
  }, [consentChosen]);

  const close = () => {
    markQuizSeen();
    setOpen(false);
  };

  return (
    <Sheet open={open} title="Ton voyage est prêt !" onClose={close} variant="modal">
      <div className="space-y-3 text-[15px] leading-relaxed text-slate-500">
        <p>Bundle Events est un projet étudiant : ton avis nous aide à l&apos;améliorer.</p>
        <p>5 questions, environ 2 minutes.</p>
      </div>
      <div className="mt-5 grid gap-2">
        <a
          href={feedbackConfig.quizUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            trackQuizOpened("end_popup");
            setOpen(false);
          }}
          className="flex h-12 items-center justify-center gap-2 rounded-xl bg-ink px-5 text-[15px] font-bold text-white transition-colors hover:bg-navy-700"
        >
          Répondre au quiz <IconExternal size={16} />
        </a>
        <button
          type="button"
          onClick={close}
          className="flex h-12 items-center justify-center rounded-xl px-5 text-[15px] font-semibold text-ink ring-1 ring-inset ring-line transition-colors hover:bg-mist"
        >
          Plus tard
        </button>
      </div>
    </Sheet>
  );
}
