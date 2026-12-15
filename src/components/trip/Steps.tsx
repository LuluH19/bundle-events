"use client";

import { Fragment, type ReactNode } from "react";
import type { Step } from "@/src/types";
import { STEPS } from "@/src/types";
import { IconCheck } from "@/src/components/ui";

interface StepsProps {
  current: Step;
  onGo: (s: Step) => void;
}

function stateOf(index: number, currentIndex: number) {
  if (index < currentIndex) return "done";
  if (index === currentIndex) return "current";
  return "todo";
}

function Dot({ state, n }: { state: string; n: number }) {
  return (
    <span
      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[12px] font-bold ring-[1.5px] ring-inset ${
        state === "done"
          ? "bg-ok text-white ring-ok"
          : state === "current"
            ? "bg-ink text-white ring-ink"
            : "bg-white text-slate-500 ring-line"
      }`}
    >
      {state === "done" ? <IconCheck size={13} /> : n}
    </span>
  );
}

export function StepsInline({ current, onGo }: StepsProps) {
  const currentIndex = STEPS.findIndex((s) => s.id === current);
  return (
    <nav aria-label="Progression" className="flex items-center gap-1.5 text-[12px] font-semibold sm:gap-2 sm:text-[13px]">
      {STEPS.map((s, i) => {
        const state = stateOf(i, currentIndex);
        const content = (
          <>
            <Dot state={state} n={i + 1} />
            <span className={`whitespace-nowrap ${state === "todo" ? "text-slate-400" : "text-ink"} ${state === "current" ? "" : "max-[359px]:sr-only"}`}>{s.label}</span>
          </>
        );
        return (
          <Fragment key={s.id}>
            {i > 0 && <span className={`h-0.5 min-w-2 flex-1 rounded ${i <= currentIndex ? "bg-ok" : "bg-line"}`} />}
            {state === "done" ? (
              <button type="button" onClick={() => onGo(s.id)} className="-my-2 flex items-center gap-1.5 py-2">
                {content}
              </button>
            ) : (
              <span className="flex items-center gap-1.5" aria-current={state === "current" ? "step" : undefined}>
                {content}
              </span>
            )}
          </Fragment>
        );
      })}
    </nav>
  );
}

export function StepBar({ current, onGo, children }: StepsProps & { children: ReactNode }) {
  return (
    <>
      <div className="grid gap-3 rounded-2xl bg-white p-3 ring-1 ring-line lg:col-span-2 lg:flex lg:items-center lg:justify-between lg:gap-8 lg:px-5 lg:py-3.5">
        <div className="min-w-0 lg:max-w-lg lg:flex-1">
          <StepsInline current={current} onGo={onGo} />
        </div>
        <div className="hidden lg:flex lg:shrink-0 lg:items-center lg:gap-5">{children}</div>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white px-4 py-3 lg:hidden">
        <div className="mx-auto flex max-w-xl items-center gap-4">{children}</div>
      </div>
    </>
  );
}
