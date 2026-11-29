"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useSession } from "@/src/hooks/useCurrentUser";
import { LoginModal } from "@/src/components/LoginModal";
import { HomeAddressModal } from "@/src/components/HomeAddressModal";
import { IconUser } from "@/src/components/ui";

const noopSubscribe = () => () => {};

export function AccountMenu() {
  const session = useSession();
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [homeOpen, setHomeOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  if (session === undefined) return <div className="h-10 w-10 shrink-0 md:w-32" aria-hidden />;
  if (!session.available) return null;

  const user = session.user;
  if (!user) {
    return (
      <>
        <button
          type="button"
          onClick={() => setLoginOpen(true)}
          className="flex shrink-0 items-center gap-2 rounded-full bg-white px-3 py-2 text-[13px] font-semibold text-ink ring-1 ring-line transition-colors hover:bg-page md:px-4"
        >
          <IconUser /> <span className="hidden sm:inline">Se connecter</span>
          <span className="sr-only sm:hidden">Se connecter</span>
        </button>
        {mounted && createPortal(<LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} />, document.body)}
      </>
    );
  }

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label={`Mon compte : ${user.email ?? "connecté"}`}
        onClick={() => setMenuOpen((o) => !o)}
        className="flex items-center gap-2 rounded-full bg-white p-1 ring-1 ring-line transition-colors hover:bg-page md:pr-4"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-nuit text-[14px] font-bold uppercase text-white">
          {user.email?.[0] ?? <IconUser />}
        </span>
        {user.email && <span className="hidden max-w-[14rem] truncate text-[14px] font-semibold text-ink md:block">{user.email}</span>}
      </button>

      {menuOpen && (
        <div role="menu" className="absolute right-0 top-[calc(100%+6px)] z-50 w-64 rounded-2xl bg-white p-1.5 shadow-lg ring-1 ring-line">
          {user.email && (
            <p className="px-3 py-2 text-[12px] text-slate-500">
              Connecté en tant que
              <span className="block truncate font-semibold text-ink">{user.email}</span>
            </p>
          )}
          <Link
            href="/#mes-voyages"
            role="menuitem"
            onClick={() => setMenuOpen(false)}
            className="block rounded-xl px-3 py-2 text-[14px] font-semibold text-ink hover:bg-mist"
          >
            Mes voyages
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              setHomeOpen(true);
            }}
            className="block w-full rounded-xl px-3 py-2 text-left text-[14px] font-semibold text-ink hover:bg-mist"
          >
            Mon adresse de domicile
            <span className="block truncate text-[12px] font-normal text-slate-500">{user.home ? user.home.label : "Pas encore renseignée"}</span>
          </button>
          <form action="/api/auth/logout" method="post">
            <button type="submit" role="menuitem" className="block w-full rounded-xl px-3 py-2 text-left text-[14px] font-semibold text-ink hover:bg-mist">
              Me déconnecter
            </button>
          </form>
        </div>
      )}
      {mounted && createPortal(<HomeAddressModal open={homeOpen} current={user.home ?? null} onClose={() => setHomeOpen(false)} />, document.body)}
    </div>
  );
}
