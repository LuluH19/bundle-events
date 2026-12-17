"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { captureEvent } from "@/src/lib/consent";
import { useSession } from "@/src/hooks/useCurrentUser";
import { AuthModal } from "@/src/components/auth/AuthModal";
import { Button, IconBookmark, IconCheck } from "@/src/components/ui";
import { fetchAccountBundleStatus, saveBundleToAccount } from "@/src/services/account";
import type { AccountBundleStatus } from "@/src/utils/account-bundle";
import { rememberPendingSave, takePendingSave } from "@/src/utils/pending-save";

const noopSubscribe = () => () => {};

function Shell({ children, done = false }: { children: React.ReactNode; done?: boolean }) {
  return (
    <section aria-label="Mes voyages" className="flex flex-wrap items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-line md:col-span-2">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${done ? "bg-ok-soft text-ok" : "bg-nuit text-white"}`}>
        {done ? <IconCheck size={18} /> : <IconBookmark size={18} />}
      </span>
      {children}
    </section>
  );
}

export function SaveToAccount({ bundleId }: { bundleId: string }) {
  const session = useSession();
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const signedIn = !!session?.user;
  const [status, setStatus] = useState<AccountBundleStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loginOpen, setLoginOpen] = useState(false);

  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    const pending = takePendingSave();
    (pending === bundleId ? saveBundleToAccount(bundleId).catch(() => null) : Promise.resolve(null))
      .then(() => fetchAccountBundleStatus(bundleId))
      .then((s) => live && setStatus(s))
      .catch(() => live && setStatus(null));
    return () => {
      live = false;
    };
  }, [bundleId, signedIn]);

  if (!session?.available) return null;

  if (!signedIn) {
    return (
      <Shell>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold text-ink">Garde ce voyage dans ton compte</p>
          <p className="text-[13px] text-slate-500">Connecte-toi ou crée ton compte : il t&apos;attendra dans « Mes voyages », sur tous tes appareils.</p>
        </div>
        <Button
          kind="dark"
          onClick={() => {
            rememberPendingSave(bundleId);
            setLoginOpen(true);
          }}
          className="w-full sm:w-auto"
        >
          Me connecter
        </Button>
        {mounted && createPortal(<AuthModal open={loginOpen} onClose={() => setLoginOpen(false)} />, document.body)}
      </Shell>
    );
  }

  if (!status) return null;

  if (status.saved) {
    return (
      <Shell done>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold text-ink">Dans tes voyages</p>
          <p className="text-[13px] text-slate-500">Tu le retrouves depuis « Mes voyages », sur tous tes appareils.</p>
        </div>
        <Link href="/#mes-voyages" className="-my-1.5 basis-full py-1.5 pl-[52px] text-[14px] font-semibold text-ink underline hover:text-billet sm:basis-auto sm:pl-0">
          Voir mes voyages
        </Link>
      </Shell>
    );
  }

  if (!status.claimable) return null;

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      setStatus(await saveBundleToAccount(bundleId));
      captureEvent("bundle_saved_to_account");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Une erreur est survenue.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Shell>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-bold text-ink">Garde ce voyage dans ton compte</p>
        <p className="text-[13px] text-slate-500">Il apparaîtra dans « Mes voyages », sur tous tes appareils.</p>
        {error && (
          <p role="alert" className="mt-1 text-[13px] font-medium text-ember-ink">
            {error}
          </p>
        )}
      </div>
      <Button kind="dark" onClick={save} disabled={saving} className="w-full sm:w-auto">
        {saving ? "Ajout…" : "Ajouter à mes voyages"}
      </Button>
    </Shell>
  );
}
