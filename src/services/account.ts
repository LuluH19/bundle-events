import type { BundleSummary, HomeAddress } from "@/src/types";
import type { AccountBundleStatus } from "@/src/utils/account-bundle";

export interface SessionInfo {
  available: boolean;
  google?: boolean;
  user: { id?: string; email: string | null; pseudo?: string | null; home?: HomeAddress | null; hasPassword?: boolean; isAdmin?: boolean } | null;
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

const AUTH_ERRORS: Record<string, string> = {
  invalid_email: "Cette adresse e-mail ne semble pas valide.",
  invalid_credentials: "E-mail ou mot de passe incorrect.",
  invalid_pseudo: "Ton pseudo doit faire de 3 à 24 caractères : lettres, chiffres, espace, point, tiret ou tiret bas.",
  weak_password: "Ton mot de passe ne respecte pas tous les critères.",
  wrong_password: "Ton mot de passe actuel est incorrect.",
  same_password: "Ton nouveau mot de passe doit être différent de ton mot de passe actuel.",
  same_password_link: "C'est déjà ton mot de passe actuel : connecte-toi avec lui, ou demande un nouveau lien pour en choisir un autre.",
  link: "Ce lien ne marche plus : il a déjà servi ou il a expiré. Demande-en un nouveau.",
  too_many: "Trop de tentatives. Réessaie dans quelques minutes.",
  unavailable: "Les comptes ne sont pas disponibles pour le moment.",
  unauthorized: "Ta session a expiré. Reconnecte-toi.",
};

async function postAuth(url: string, body: Record<string, unknown>, method = "POST"): Promise<Record<string, unknown>> {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = ((await res.json().catch(() => null)) as Record<string, unknown> | null) ?? {};
  if (!res.ok) {
    const code = typeof json.error === "string" ? json.error : "";
    throw new Error(AUTH_ERRORS[code] ?? "Une erreur est survenue. Réessaie dans un instant.");
  }
  return json;
}

export async function requestSignupLink(email: string): Promise<void> {
  await postAuth("/api/auth/signup", { email });
}

export async function completeSignup(input: { jeton: string; email: string; pseudo: string; password: string; remember: boolean }): Promise<void> {
  await postAuth("/api/auth/signup/complete", input);
}

export async function logIn(input: { email: string; password: string; remember: boolean }): Promise<void> {
  await postAuth("/api/auth/login", input);
}

export async function requestPasswordReset(email: string): Promise<void> {
  await postAuth("/api/auth/password/forgot", { email });
}

export async function resetPassword(input: { jeton: string; password: string; remember: boolean }): Promise<void> {
  await postAuth("/api/auth/password/reset", input);
}

export async function updatePseudo(pseudo: string): Promise<string> {
  const json = await postAuth("/api/me/profile", { pseudo }, "PATCH");
  return String(json.pseudo ?? pseudo);
}

export async function changePassword(input: { current: string; password: string }): Promise<void> {
  await postAuth("/api/me/password", input);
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
