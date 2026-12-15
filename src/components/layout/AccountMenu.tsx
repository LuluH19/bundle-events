"use client";

import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { adminConfig } from "@/src/config/admin";
import { useSession } from "@/src/hooks/useCurrentUser";
import { resetUser } from "@/src/lib/consent";
import { IconUser } from "@/src/components/ui";

const AuthModal = lazy(() => import("@/src/components/auth/AuthModal").then((m) => ({ default: m.AuthModal })));

const noopSubscribe = () => () => {};

const ITEM = "block w-full rounded-xl px-3 py-2 text-left text-[14px] font-semibold text-ink hover:bg-mist";

export function AccountMenu() {
  const session = useSession();
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [authOpen, setAuthOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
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

  if (session === undefined) return <div className="h-9 w-10 shrink-0 sm:w-32" aria-hidden />;
  if (!session.available) return null;

  const user = session.user;
  if (!user) {
    return (
      <>
        <button
          type="button"
          onClick={() => setAuthOpen(true)}
          className="flex h-9 shrink-0 items-center gap-2 rounded-full bg-white px-3 text-[13px] font-semibold text-ink ring-1 ring-line transition-colors hover:bg-page md:px-4"
        >
          <IconUser /> <span className="hidden sm:inline">Se connecter</span>
          <span className="sr-only sm:hidden">Se connecter</span>
        </button>
        {mounted &&
          authOpen &&
          createPortal(
            <Suspense fallback={null}>
              <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
            </Suspense>,
            document.body,
          )}
      </>
    );
  }

  const name = user.pseudo || user.email || "Mon compte";

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label={`Mon compte : ${name}`}
        onClick={() => setMenuOpen((o) => !o)}
        // ph-no-capture: PostHog autocapture and replay skip the pseudo / e-mail shown here.
        className="ph-no-capture flex items-center gap-2 rounded-full bg-white p-1 ring-1 ring-line transition-colors hover:bg-page md:pr-4"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-nuit text-[14px] font-bold uppercase text-white">
          {name[0] ?? <IconUser />}
        </span>
        <span className="hidden max-w-[14rem] truncate text-[14px] font-semibold text-ink md:block">{name}</span>
      </button>

      {menuOpen && (
        <div role="menu" className="absolute right-0 top-[calc(100%+6px)] z-50 w-64 rounded-2xl bg-white p-1.5 shadow-lg ring-1 ring-line">
          <p className="ph-no-capture px-3 py-2 text-[12px] text-slate-500">
            Connecté en tant que
            <span className="block truncate font-semibold text-ink">{name}</span>
            {user.pseudo && user.email && <span className="block truncate">{user.email}</span>}
          </p>
          <Link href="/compte" role="menuitem" onClick={() => setMenuOpen(false)} className={ITEM}>
            Mon compte
          </Link>
          <Link href="/#mes-voyages" role="menuitem" onClick={() => setMenuOpen(false)} className={ITEM}>
            Mes voyages
          </Link>
          {user.isAdmin && (
            <Link href={adminConfig.newsPath} role="menuitem" onClick={() => setMenuOpen(false)} className={ITEM}>
              Administration
            </Link>
          )}
          <form action="/api/auth/logout" method="post" onSubmit={() => resetUser()}>
            <button type="submit" role="menuitem" className={ITEM}>
              Me déconnecter
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
