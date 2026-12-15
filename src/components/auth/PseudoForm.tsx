"use client";

import { useState } from "react";
import Link from "next/link";
import { captureEvent } from "@/src/lib/consent";
import { authConfig } from "@/src/config/auth";
import { Button } from "@/src/components/ui";
import { Field, FormError, INPUT_CLASS } from "@/src/components/auth/fields";
import { useSignedInRedirect } from "@/src/components/auth/useSignedInRedirect";
import { updatePseudo } from "@/src/services/account";
import { normalizePseudo } from "@/src/utils/auth";

export function PseudoForm({ suggestion, next }: { suggestion: string; next: string }) {
  const [pseudo, setPseudo] = useState(suggestion);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [touched, setTouched] = useState(false);
  const done = useSignedInRedirect(next);
  const invalid = touched && !normalizePseudo(pseudo);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!normalizePseudo(pseudo)) return;
    setBusy(true);
    setError("");
    try {
      await updatePseudo(pseudo.trim());
      captureEvent("signup_completed", { method: "google" });
      await done();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Une erreur est survenue.");
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <Field
        label="Pseudo"
        htmlFor="google-pseudo"
        hint={
          <p id="google-pseudo-hint" className={`text-[12px] ${invalid ? "font-medium text-ember-ink" : "text-slate-500"}`}>
            {authConfig.pseudoMinLength} à {authConfig.pseudoMaxLength} caractères : lettres, chiffres, espace, point, tiret ou tiret bas.
          </p>
        }
      >
        <input
          id="google-pseudo"
          name="pseudo"
          autoComplete="nickname"
          required
          maxLength={authConfig.pseudoMaxLength}
          value={pseudo}
          onChange={(e) => setPseudo(e.target.value)}
          aria-invalid={invalid}
          aria-describedby="google-pseudo-hint"
          className={INPUT_CLASS}
        />
      </Field>
      <FormError message={error} />
      <Button type="submit" kind="primary" disabled={busy} className="w-full">
        {busy ? "Enregistrement…" : "C'est parti"}
      </Button>
      <p className="text-[12px] leading-relaxed text-slate-500">
        Pas de mot de passe à choisir : tu te connectes avec Google.{" "}
        <Link href="/confidentialite" className="font-semibold text-ink underline hover:text-billet">
          Politique de confidentialité
        </Link>
      </p>
    </form>
  );
}
