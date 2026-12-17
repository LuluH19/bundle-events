"use client";

import { usePathname } from "next/navigation";
import { feedbackConfig } from "@/src/config/feedback";
import { IconChat, IconExternal } from "@/src/components/ui";
import { trackQuizOpened } from "@/src/components/feedback/quiz";

const TRIP_PAGE = /^\/[^/]+\/(voyage|reserver)\/?$/;

export function FeedbackButton() {
  const pathname = usePathname() ?? "";
  const lifted = TRIP_PAGE.test(pathname);

  return (
    <a
      href={feedbackConfig.quizUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Ton avis — Donner mon avis sur Bundle Events (nouvel onglet)"
      onClick={() => trackQuizOpened("floating_button")}
      className={`fixed left-4 z-30 flex items-center gap-2 rounded-full bg-white p-1.5 text-[14px] font-bold text-ink shadow-[0_8px_24px_-6px_rgba(22,21,58,0.35)] ring-1 ring-line transition-transform animate-fade-up hover:-translate-y-0.5 hover:ring-ink/30 active:scale-95 md:left-5 md:pr-4 ${
        lifted ? "bottom-[88px] lg:bottom-5" : "bottom-5"
      }`}
    >
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-nuit text-white">
        <IconChat size={16} />
      </span>
      <span className="hidden md:inline">Ton avis</span>
      <IconExternal size={14} className="hidden text-slate-400 md:block" />
    </a>
  );
}
