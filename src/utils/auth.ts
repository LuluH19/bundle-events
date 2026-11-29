import { authConfig } from "@/src/config/auth";

const EMAIL_RE = /^[^\s@"<>(),;:\\]+@[^\s@"<>(),;:\\]+\.[^\s@"<>(),;:\\]+$/;
const TOKEN_RE = /^[a-f0-9]{40,128}$/i;

export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (!email || email.length > authConfig.maxEmailLength || !EMAIL_RE.test(email)) return null;
  return email;
}

export function isLoginToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_RE.test(value);
}

export function confirmLink(siteUrl: string, token: string): string {
  const url = new URL(authConfig.confirmPath, siteUrl.replace(/\/$/, "") + "/");
  url.searchParams.set("jeton", token);
  return url.toString();
}

export function sameOrigin(origin: string | null, host: string | null): boolean {
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
