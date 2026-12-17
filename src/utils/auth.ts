import { authConfig } from "@/src/config/auth";

const EMAIL_RE = /^[^\s@"<>(),;:\\]+@[^\s@"<>(),;:\\]+\.[^\s@"<>(),;:\\]+$/;
const TOKEN_RE = /^[a-f0-9]{40,128}$/i;
const PSEUDO_RE = /^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u;

export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (!email || email.length > authConfig.maxEmailLength || !EMAIL_RE.test(email)) return null;
  return email;
}

export function normalizePseudo(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const pseudo = value.normalize("NFC").trim().replace(/\s+/g, " ");
  if (pseudo.length < authConfig.pseudoMinLength || pseudo.length > authConfig.pseudoMaxLength) return null;
  return PSEUDO_RE.test(pseudo) ? pseudo : null;
}

export function isLoginToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_RE.test(value);
}

function siteLink(siteUrl: string, path: string, params: Record<string, string>): string {
  const url = new URL(path, siteUrl.replace(/\/$/, "") + "/");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url.toString();
}

export function signupLink(siteUrl: string, token: string, email: string): string {
  return siteLink(siteUrl, authConfig.signupPath, { jeton: token, email });
}

export function resetLink(siteUrl: string, token: string): string {
  return siteLink(siteUrl, authConfig.resetPath, { jeton: token });
}

export function loginLink(siteUrl: string): string {
  return siteLink(siteUrl, authConfig.loginPath, {});
}

export function safeReturnPath(value: unknown): string {
  const fallback = authConfig.signedInPath;
  if (typeof value !== "string" || !value.startsWith("/") || value.length > authConfig.maxReturnPathLength) return fallback;
  const base = "https://site.invalid";
  try {
    const url = new URL(value, base);
    const path = `${url.pathname}${url.search}${url.hash}`;
    if (url.origin !== base || path === "/" || path.startsWith("//")) return fallback;
    return /^\/(api|connexion|inscription)(\/|$)/.test(url.pathname) ? fallback : path;
  } catch {
    return fallback;
  }
}

export function pseudoPath(next: string): string {
  return `${authConfig.pseudoPath}?${new URLSearchParams({ suite: next })}`;
}

export function suggestPseudo(metadata: Record<string, unknown> | undefined): string {
  const name = metadata?.full_name ?? metadata?.name;
  return (typeof name === "string" && normalizePseudo(name.trim().split(/\s+/)[0])) || "";
}

export function sameOrigin(origin: string | null, host: string | null): boolean {
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
