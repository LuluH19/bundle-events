"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { IconClose } from "@/src/components/ui";
import { popoverPlacement } from "@/src/utils/date-picker";

interface SheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  variant?: "drawer" | "modal";
  anchor?: HTMLElement | null;
  wide?: boolean;
}

const DESKTOP = "(min-width: 768px)";

export function Sheet({ open, title, onClose, children, footer, variant = "drawer", anchor = null, wide = false }: SheetProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCloseRef.current();
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
      if (opener?.isConnected) opener.focus();
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !anchor) return;
    const place = () => {
      const el = panelRef.current;
      if (!el) return;
      if (!window.matchMedia(DESKTOP).matches) {
        el.style.top = "";
        el.style.left = "";
        el.style.maxHeight = "";
        return;
      }
      const height = Array.from(el.children).reduce((sum, child) => sum + (child as HTMLElement).scrollHeight, 0);
      const p = popoverPlacement(anchor.getBoundingClientRect(), { width: window.innerWidth, height: window.innerHeight }, { width: el.offsetWidth, height });
      el.style.top = `${p.top}px`;
      el.style.left = `${p.left}px`;
      el.style.maxHeight = `${p.maxHeight}px`;
    };
    place();
    let rafId: number | null = null;
    const onResize = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        place();
      });
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [open, anchor]);

  if (!open) return null;

  const width = wide ? "md:w-[720px]" : "md:w-[460px]";
  const panel = anchor
    ? `md:fixed md:rounded-3xl md:animate-fade-up ${width}`
    : variant === "modal"
      ? `md:m-auto md:max-h-[85dvh] md:rounded-3xl md:animate-fade-up ${width}`
      : "md:ml-auto md:h-full md:max-h-none md:w-[460px] md:rounded-none md:rounded-l-3xl md:animate-slide-in";

  return (
    <div className="fixed inset-0 z-[60] flex items-end md:items-stretch" role="dialog" aria-modal="true" aria-label={title}>
      <div onClick={onClose} className={`absolute inset-0 bg-nuit/45 animate-fade-in ${anchor ? "md:bg-transparent" : ""}`} />
      <div
        ref={panelRef}
        className={`relative flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-page shadow-[0_-12px_48px_-12px_rgba(22,21,58,0.4)] animate-sheet-up ${panel}`}
      >
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-line md:hidden" />
        <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-3 md:pt-5">
          <h2 className="font-display text-[21px] font-extrabold leading-tight text-ink">{title}</h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-ink ring-1 ring-line transition-colors hover:bg-mist"
          >
            <IconClose size={16} />
          </button>
        </div>
        <div className="scroll-slim min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>
        {footer && <div className="border-t border-line bg-white px-5 py-4">{footer}</div>}
      </div>
    </div>
  );
}
