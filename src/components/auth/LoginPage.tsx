"use client";

import { useState } from "react";
import { AuthPanel, type AuthMode } from "@/src/components/auth/AuthForms";
import { FormError } from "@/src/components/auth/fields";
import { useSignedInRedirect } from "@/src/components/auth/useSignedInRedirect";

export function LoginPage({ initialMode, googleFailed = false }: { initialMode: AuthMode; googleFailed?: boolean }) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const done = useSignedInRedirect();
  return (
    <div className="flex flex-col gap-4">
      <FormError message={googleFailed ? "La connexion avec Google n'a pas marché. Réessaie, ou utilise ton e-mail." : ""} />
      <AuthPanel key={mode} mode={mode} onMode={setMode} onSuccess={() => void done()} />
    </div>
  );
}
