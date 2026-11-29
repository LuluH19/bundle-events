import type { BundleSummary, HomeAddress } from "@/src/types";
import type { AccountBundleStatus } from "@/src/utils/account-bundle";

export interface SessionInfo {
  available: boolean;
  user: { email: string | null; home?: HomeAddress | null } | null;
}

const HOME_ERRORS: Record<string, string> = {
  invalid_home: "Cette adresse n'est pas valide. Choisis-la dans la liste.",
  too_many: "Trop de modifications. Réessaie dans quelques minutes.",
  unauthorized: "Ta session a expiré. Reconnecte-toi.",
};

async function writeHome(method: "PUT" | "DELETE", home?: HomeAddress): Promise<HomeAddress | null> {
  const res = await fetch("/api/me/home", {
    method,
    headers: { "Content-Type": "application/json" },
    ...(home ? { body: JSON.stringify(home) } : {}),
  });
  if (!res.ok) {
    const code = ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "";
    throw new Error(HOME_ERRORS[code] ?? "On n'a pas pu enregistrer ton adresse. Réessaie dans un instant.");
  }
  return ((await res.json()) as { home: HomeAddress | null }).home;
}

export function saveHomeAddress(home: HomeAddress): Promise<HomeAddress | null> {
  return writeHome("PUT", home);
}

export function deleteHomeAddress(): Promise<HomeAddress | null> {
  return writeHome("DELETE");
}

const LOGIN_ERRORS: Record<string, string> = {
  invalid_email: "Cette adresse e-mail ne semble pas valide.",
  too_many: "Trop de demandes. Réessaie dans quelques minutes.",
  unavailable: "La connexion n'est pas disponible pour le moment.",
};

export async function fetchSession(): Promise<SessionInfo> {
  const res = await fetch("/api/auth/session", { cache: "no-store" });
  if (!res.ok) return { available: false, user: null };
  return (await res.json()) as SessionInfo;
}

export async function fetchMyBundles(): Promise<BundleSummary[] | null> {
  const res = await fetch("/api/me/bundles", { cache: "no-store" });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`fetchMyBundles failed: ${res.status}`);
  const json = (await res.json()) as { bundles: BundleSummary[] };
  return json.bundles;
}

export async function requestLoginLink(email: string): Promise<void> {
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  if (res.ok) return;
  const code = ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "";
  throw new Error(LOGIN_ERRORS[code] ?? "On n'a pas pu t'envoyer le lien. Réessaie dans un instant.");
}

const SAVE_ERRORS: Record<string, string> = {
  owned: "Ce voyage est déjà rangé dans un autre compte. Tu peux toujours l'ouvrir avec son lien.",
  too_many: "Trop de demandes. Réessaie dans quelques minutes.",
  unauthorized: "Ta session a expiré. Reconnecte-toi.",
};

export async function fetchAccountBundleStatus(uuid: string): Promise<AccountBundleStatus | null> {
  const res = await fetch(`/api/me/bundles/${uuid}`, { cache: "no-store" });
  if (res.status === 401 || res.status === 404) return null;
  if (!res.ok) throw new Error(`fetchAccountBundleStatus failed: ${res.status}`);
  return (await res.json()) as AccountBundleStatus;
}

export async function saveBundleToAccount(uuid: string): Promise<AccountBundleStatus> {
  const res = await fetch(`/api/me/bundles/${uuid}`, { method: "POST" });
  if (!res.ok) {
    const code = ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "";
    throw new Error(SAVE_ERRORS[code] ?? "On n'a pas pu ajouter ce voyage. Réessaie dans un instant.");
  }
  return (await res.json()) as AccountBundleStatus;
}
