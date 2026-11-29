"use client";

import { useState } from "react";
import { Sheet } from "@/src/components/Sheet";
import { refreshSession } from "@/src/hooks/useCurrentUser";
import { AUTH_TITLES, AuthPanel, type AuthMode } from "@/src/components/auth/AuthForms";

interface AuthModalProps {
  open: boolean;
  initialMode?: AuthMode;
  onClose: () => void;
}

export function AuthModal({ open, initialMode = "login", onClose }: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [openedWith, setOpenedWith] = useState(initialMode);
  if (open && openedWith !== initialMode) {
    setOpenedWith(initialMode);
    setMode(initialMode);
  }

  const close = () => {
    onClose();
    setMode(initialMode);
  };

  return (
    <Sheet open={open} title={AUTH_TITLES[mode]} onClose={close} variant="modal">
      <AuthPanel
        key={mode}
        mode={mode}
        onMode={setMode}
        onSuccess={async () => {
          await refreshSession();
          close();
        }}
      />
    </Sheet>
  );
}
