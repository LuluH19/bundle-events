"use client";

import { useState } from "react";
import { AuthPanel, type AuthMode } from "@/src/components/auth/AuthForms";
import { useSignedInRedirect } from "@/src/components/auth/useSignedInRedirect";

export function LoginPage({ initialMode }: { initialMode: AuthMode }) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const done = useSignedInRedirect();
  return <AuthPanel key={mode} mode={mode} onMode={setMode} onSuccess={() => void done()} />;
}
