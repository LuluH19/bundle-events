"use client";

import { useSyncExternalStore } from "react";
import { fetchSession, type SessionInfo } from "@/src/services/account";

export interface SessionUser {
  email: string | null;
}

let state: SessionInfo | undefined;
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();

function load() {
  if (pending) return;
  pending = fetchSession()
    .catch((): SessionInfo => ({ available: false, user: null }))
    .then((s) => {
      state = s;
      listeners.forEach((l) => l());
    });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  load();
  return () => listeners.delete(listener);
}

export function useSession(): SessionInfo | undefined {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => undefined,
  );
}

export function useCurrentUser(): SessionUser | null | undefined {
  const session = useSession();
  return session === undefined ? undefined : session.user;
}
