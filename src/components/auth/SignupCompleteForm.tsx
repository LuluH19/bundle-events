"use client";

import { useState } from "react";
import Link from "next/link";
import { captureEvent } from "@/src/lib/consent";
import { authConfig } from "@/src/config/auth";
import { Button } from "@/src/components/ui";
import { useSignedInRedirect } from "@/src/components/auth/useSignedInRedirect";
import { completeSignup } from "@/src/services/account";
import { normalizePseudo } from "@/src/utils/auth";
import { isStrongPassword } from "@/src/utils/password";
import { Field, FormError, INPUT_CLASS, PasswordField, RememberMe } from "@/src/components/auth/fields";

export function SignupCompleteForm({ jeton, email }: { jeton: string; email: string }) {
  const [pseudo, setPseudo] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const done = useSignedInRedirect();
  const [error, setError] = useState("");
  const [touched, setTouched] = useState(false);

  const pseudoOk = !!normalizePseudo(pseudo);
  const strong = isStrongPassword(password, { email, pseudo });
  const same = !!confirm && confirm === password;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!pseudoOk || !strong || !same) return;
    setBusy(true);
    setError("");
    try {
      await completeSignup({ jeton, email, pseudo: pseudo.trim(), password, remember });
      captureEvent("signup_completed", { remember });
      await done();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Une erreur est survenue.");
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <Field label="Adresse e-mail" htmlFor="signup-done-email">
        <input id="signup-done-email" type="email" autoComplete="username" value={email} readOnly disabled className={INPUT_CLASS} />
      </Field>
      <Field
        label="Pseudo"
        htmlFor="signup-pseudo"
        hint={
          <p className={`text-[12px] ${touched && !pseudoOk ? "font-medium text-ember-ink" : "text-slate-500"}`}>
            {authConfig.pseudoMinLength} à {authConfig.pseudoMaxLength} caractères : lettres, chiffres, espace, point, tiret ou tiret bas. Il s&apos;affiche
            dans ton compte.
          </p>
        }
      >
        <input
          id="signup-pseudo"
          name="pseudo"
          autoComplete="nickname"
          required
          maxLength={authConfig.pseudoMaxLength}
          value={pseudo}
          onChange={(e) => setPseudo(e.target.value)}
          aria-invalid={touched && !pseudoOk}
          className={INPUT_CLASS}
        />
      </Field>
      <PasswordField label="Mot de passe" value={password} onChange={setPassword} autoComplete="new-password" withRules context={{ email, pseudo }} />
      <div className="flex flex-col gap-2">
        <PasswordField label="Confirme ton mot de passe" value={confirm} onChange={setConfirm} autoComplete="new-password" name="confirm" />
        {touched && !same && <p className="text-[12px] font-medium text-ember-ink">Les deux mots de passe ne sont pas identiques.</p>}
      </div>
      <RememberMe checked={remember} onChange={setRemember} label={`Rester connecté sur cet appareil pendant ${authConfig.rememberLabel}`} />
      <FormError message={error} />
      <Button type="submit" kind="primary" disabled={busy} className="w-full">
        {busy ? "Création du compte…" : "Créer mon compte"}
      </Button>
      <p className="text-[12px] leading-relaxed text-slate-500">
        Ton mot de passe est chiffré : personne chez Bundle Events ne peut le lire.{" "}
        <Link href="/confidentialite" className="font-semibold text-ink underline hover:text-billet">
          Politique de confidentialité
        </Link>
      </p>
    </form>
  );
}
