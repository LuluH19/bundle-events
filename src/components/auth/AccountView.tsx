"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { captureEvent, resetUser } from "@/src/lib/consent";
import { authConfig } from "@/src/config/auth";
import { setSessionPseudo, useSession, type SessionUser } from "@/src/hooks/useCurrentUser";
import { changePassword, updatePseudo } from "@/src/services/account";
import { normalizePseudo } from "@/src/utils/auth";
import { isSamePassword, isStrongPassword } from "@/src/utils/password";
import { Button, IconHome, IconLock, IconUser } from "@/src/components/ui";
import { HomeAddressModal } from "@/src/components/HomeAddressModal";
import { AuthModal } from "@/src/components/auth/AuthModal";
import { Field, FormError, INPUT_CLASS, PasswordField, SentNotice } from "@/src/components/auth/fields";

const noopSubscribe = () => () => {};

function Section({ icon, title, lead, children }: { icon: ReactNode; title: string; lead?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-5 ring-1 ring-line md:p-6">
      <div className={`flex gap-3 ${lead ? "items-start" : "items-center"}`}>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-nuit text-white">{icon}</span>
        <div className="min-w-0">
          <h2 className="font-display text-[20px] font-extrabold leading-tight text-ink">{title}</h2>
          {lead && <p className="mt-1 text-[14px] leading-relaxed text-slate-500">{lead}</p>}
        </div>
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function ProfileSection({ user }: { user: SessionUser }) {
  const [pseudo, setPseudo] = useState(user.pseudo ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const valid = !!normalizePseudo(pseudo);
  const changed = pseudo.trim() !== (user.pseudo ?? "");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) {
      setError(`Ton pseudo doit faire de ${authConfig.pseudoMinLength} à ${authConfig.pseudoMaxLength} caractères : lettres, chiffres, espace, point, tiret ou tiret bas.`);
      return;
    }
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const next = await updatePseudo(pseudo.trim());
      setSessionPseudo(next);
      setPseudo(next);
      setSaved(true);
      captureEvent("profile_updated");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Une erreur est survenue.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section icon={<IconUser size={18} />} title="Profil">
      <form onSubmit={submit} className="grid gap-4">
        <Field label="Adresse e-mail" htmlFor="account-email">
          <input id="account-email" type="email" value={user.email ?? ""} readOnly disabled className={INPUT_CLASS} />
        </Field>
        <Field label="Pseudo" htmlFor="account-pseudo">
          <input
            id="account-pseudo"
            autoComplete="nickname"
            maxLength={authConfig.pseudoMaxLength}
            value={pseudo}
            onChange={(e) => {
              setPseudo(e.target.value);
              setSaved(false);
            }}
            className={INPUT_CLASS}
          />
        </Field>
        <FormError message={error} />
        {saved && <SentNotice>Pseudo enregistré.</SentNotice>}
        <Button type="submit" kind="dark" disabled={busy || !changed} className="w-full sm:w-auto sm:justify-self-start">
          {busy ? "Enregistrement…" : "Enregistrer mon pseudo"}
        </Button>
      </form>
    </Section>
  );
}

function HomeSection({ user }: { user: SessionUser }) {
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [open, setOpen] = useState(false);
  const home = user.home ?? null;

  return (
    <Section icon={<IconHome size={18} />} title="Adresse de domicile" lead="Facultative. Elle remplit ton point de départ à chaque nouvelle recherche.">
      <div className="flex flex-wrap items-center gap-3">
        <div className="ph-no-capture min-w-0 flex-1">
          {home ? (
            <>
              <p className="truncate text-[15px] font-semibold text-ink">{home.label}</p>
              <p className="truncate text-[13px] text-slate-500">{home.address}</p>
            </>
          ) : (
            <p className="text-[14px] text-slate-500">Pas encore renseignée.</p>
          )}
        </div>
        <Button kind="ghost" onClick={() => setOpen(true)} className="w-full sm:w-auto">
          {home ? "Modifier" : "Ajouter mon adresse"}
        </Button>
      </div>
      {mounted && createPortal(<HomeAddressModal open={open} current={home} onClose={() => setOpen(false)} />, document.body)}
    </Section>
  );
}

function PasswordSection({ user }: { user: SessionUser }) {
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const needsCurrent = user.hasPassword !== false;
  const strong = isStrongPassword(password, { email: user.email, pseudo: user.pseudo });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!strong || (needsCurrent && !current)) {
      setError(needsCurrent && !current ? "Indique ton mot de passe actuel." : "Ton nouveau mot de passe ne respecte pas tous les critères.");
      return;
    }
    if (needsCurrent && isSamePassword(current, password)) {
      setError("Ton nouveau mot de passe doit être différent de ton mot de passe actuel.");
      return;
    }
    setBusy(true);
    setError("");
    setDone(false);
    try {
      await changePassword({ current, password });
      setCurrent("");
      setPassword("");
      setDone(true);
      captureEvent("password_changed");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Une erreur est survenue.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section icon={<IconLock size={18} />} title="Mot de passe" lead={needsCurrent ? undefined : "Ton compte n'a pas encore de mot de passe. Choisis-en un si tu veux aussi te connecter avec ton e-mail."}>
      <form onSubmit={submit} className="grid gap-4" noValidate>
        <input type="email" autoComplete="username" value={user.email ?? ""} readOnly hidden />
        {needsCurrent && <PasswordField label="Mot de passe actuel" value={current} onChange={setCurrent} autoComplete="current-password" name="current" />}
        <PasswordField
          label="Nouveau mot de passe"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          withRules
          context={{ email: user.email, pseudo: user.pseudo }}
        />
        <FormError message={error} />
        {done && <SentNotice>Mot de passe changé.</SentNotice>}
        <Button type="submit" kind="dark" disabled={busy} className="w-full sm:w-auto sm:justify-self-start">
          {busy ? "Enregistrement…" : "Changer mon mot de passe"}
        </Button>
      </form>
    </Section>
  );
}

export function AccountView() {
  const session = useSession();
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [authOpen, setAuthOpen] = useState(false);

  if (session === undefined) {
    return <div className="grid gap-4">{[0, 1, 2].map((i) => <div key={i} className="h-40 animate-pulse rounded-2xl bg-mist" />)}</div>;
  }

  if (!session.user) {
    return (
      <div className="rounded-2xl bg-white p-6 ring-1 ring-line">
        <p className="text-[15px] text-slate-500">Connecte-toi pour voir et modifier les infos de ton compte.</p>
        <Button kind="primary" onClick={() => setAuthOpen(true)} className="mt-4 w-full sm:w-auto">
          Me connecter
        </Button>
        {mounted && createPortal(<AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />, document.body)}
      </div>
    );
  }

  const user = session.user;
  return (
    <div className="grid gap-4">
      <ProfileSection user={user} />
      <HomeSection user={user} />
      <PasswordSection user={user} />
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <Link href="/#mes-voyages" className="py-1.5 text-[14px] font-semibold text-ink underline hover:text-billet">
          Voir mes voyages
        </Link>
        <form action="/api/auth/logout" method="post" onSubmit={() => resetUser()}>
          <button type="submit" className="py-1.5 text-[14px] font-semibold text-slate-500 underline hover:text-billet">
            Me déconnecter
          </button>
        </form>
      </div>
    </div>
  );
}
