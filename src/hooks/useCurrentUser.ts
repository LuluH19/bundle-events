"use client";

import { useSyncExternalStore } from "react";
import type { HomeAddress } from "@/src/types";
import { fetchSession, type SessionInfo } from "@/src/services/account";

export interface SessionUser {
  email: string | null;
  pseudo?: string | null;
  home?: HomeAddress | null;
  hasPassword?: boolean;
  isAdmin?: boolean;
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

function notify() {
  listeners.forEach((l) => l());
}

export function setSessionHome(home: HomeAddress | null) {
  if (!state?.user) return;
  state = { ...state, user: { ...state.user, home } };
  notify();
}

export function setSessionPseudo(pseudo: string) {
  if (!state?.user) return;
  state = { ...state, user: { ...state.user, pseudo } };
  notify();
}

export async function refreshSession(): Promise<SessionInfo> {
  const next = await fetchSession().catch((): SessionInfo => ({ available: false, user: null }));
  state = next;
  pending = Promise.resolve();
  notify();
  return next;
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
