"use client";

import { useState } from "react";
import { captureEvent } from "@/src/lib/consent";
import { authConfig } from "@/src/config/auth";
import { Button } from "@/src/components/ui";
import { useSignedInRedirect } from "@/src/components/auth/useSignedInRedirect";
import { resetPassword } from "@/src/services/account";
import { isStrongPassword } from "@/src/utils/password";
import { FormError, PasswordField, RememberMe } from "@/src/components/auth/fields";

export function ResetPasswordForm({ jeton }: { jeton: string }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const done = useSignedInRedirect();
  const [error, setError] = useState("");
  const [touched, setTouched] = useState(false);
  const same = !!confirm && confirm === password;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!isStrongPassword(password) || !same) return;
    setBusy(true);
    setError("");
    try {
      await resetPassword({ jeton, password, remember });
      captureEvent("password_reset_completed");
      await done();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Une erreur est survenue.");
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <PasswordField label="Nouveau mot de passe" value={password} onChange={setPassword} autoComplete="new-password" withRules />
      <div className="flex flex-col gap-2">
        <PasswordField label="Confirme ton mot de passe" value={confirm} onChange={setConfirm} autoComplete="new-password" name="confirm" />
        {touched && !same && <p className="text-[12px] font-medium text-ember-ink">Les deux mots de passe ne sont pas identiques.</p>}
      </div>
      <RememberMe checked={remember} onChange={setRemember} label={`Rester connecté sur cet appareil pendant ${authConfig.rememberLabel}`} />
      <FormError message={error} />
      <Button type="submit" kind="primary" disabled={busy} className="w-full">
        {busy ? "Enregistrement…" : "Changer mon mot de passe"}
      </Button>
    </form>
  );
}
