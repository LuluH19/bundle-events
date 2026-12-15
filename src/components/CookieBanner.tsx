"use client";

import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Button } from "@/src/components/ui";
import { getConsent, OPEN_CONSENT_EVENT, setConsent, subscribeConsent } from "@/src/lib/consent";
import type { StoredConsent } from "@/src/utils/consent";

const Sheet = lazy(() => import("@/src/components/Sheet").then((m) => ({ default: m.Sheet })));

const UNKNOWN = "unknown" as const;

export function CookieBanner() {
  const consent = useSyncExternalStore<StoredConsent | null | typeof UNKNOWN>(subscribeConsent, getConsent, () => UNKNOWN);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [analytics, setAnalytics] = useState(false);

  useEffect(() => {
    const open = () => {
      setAnalytics(getConsent()?.analytics === "granted");
      setSettingsOpen(true);
    };
    window.addEventListener(OPEN_CONSENT_EVENT, open);
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, open);
  }, []);

  const choose = (granted: boolean) => {
    setConsent(granted ? "granted" : "denied");
    setSettingsOpen(false);
  };

  return (
    <>
      {consent === null && !settingsOpen && (
        <section
          aria-label="Cookies"
          className="fixed inset-x-3 bottom-3 z-50 rounded-2xl bg-white p-5 shadow-lg ring-1 ring-line md:inset-x-auto md:bottom-6 md:left-6 md:max-w-md"
        >
          <p className="font-display text-[18px] font-extrabold text-ink">Un petit mot sur les cookies</p>
          <p className="mt-2 text-[14px] leading-relaxed text-slate-500">
            Certains cookies sont nécessaires au site : ta connexion et ce choix. Avec ton accord, on mesure aussi l&apos;audience pour
            améliorer l&apos;app.
          </p>
          <p className="mt-1.5 text-[14px] leading-relaxed text-slate-500">
            Tu peux changer d&apos;avis à tout moment depuis «&nbsp;Gérer les cookies&nbsp;».{" "}
            <Link href="/cookies" prefetch={false} className="font-semibold text-ink underline hover:text-billet">
              En savoir plus
            </Link>
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button kind="dark" onClick={() => choose(false)} className="w-full">
              Tout refuser
            </Button>
            <Button kind="dark" onClick={() => choose(true)} className="w-full">
              Tout accepter
            </Button>
          </div>
          <button
            type="button"
            onClick={() => {
              setAnalytics(false);
              setSettingsOpen(true);
            }}
            className="mt-1.5 w-full py-1.5 text-center text-[13px] font-semibold text-ink underline hover:text-billet"
          >
            Personnaliser
          </button>
        </section>
      )}

      {settingsOpen && (
        <Suspense fallback={null}>
          <Sheet open={settingsOpen} title="Gérer les cookies" onClose={() => setSettingsOpen(false)} variant="modal">
        <div className="grid gap-3">
          <div className="rounded-xl bg-page p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[15px] font-bold text-ink">Nécessaires</p>
              <span className="text-[13px] font-semibold text-slate-500">Toujours actifs</span>
            </div>
            <p className="mt-1 text-[13px] leading-relaxed text-slate-500">Ta session si tu te connectes et le souvenir de ce choix. Sans eux, le site ne marche pas.</p>
          </div>
          <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl bg-page p-4">
            <span>
              <span className="block text-[15px] font-bold text-ink">Mesure d&apos;audience</span>
              <span className="mt-1 block text-[13px] leading-relaxed text-slate-500">
                PostHog et Google Analytics : pages vues, clics et performances, pour comprendre ce qui marche et améliorer l&apos;app. Si
                tu es connecté, PostHog relie ces mesures à l&apos;identifiant interne de ton compte (jamais ton e-mail ni ton pseudo).
              </span>
            </span>
            <input
              type="checkbox"
              checked={analytics}
              onChange={(e) => setAnalytics(e.target.checked)}
              className="mt-1 h-5 w-5 shrink-0 accent-billet"
            />
          </label>
        </div>
        <Button kind="dark" onClick={() => choose(analytics)} className="mt-5 w-full">
          Enregistrer mes choix
        </Button>
        <p className="mt-3 text-[12px] text-slate-500">
          Le détail est sur la page{" "}
          <Link href="/cookies" className="font-semibold text-ink underline hover:text-billet" onClick={() => setSettingsOpen(false)}>
            Cookies
          </Link>
          .
        </p>
          </Sheet>
        </Suspense>
      )}
    </>
  );
}

export function ManageCookiesButton({ className }: { className?: string }) {
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_CONSENT_EVENT))} className={className}>
      Gérer les cookies
    </button>
  );
}
