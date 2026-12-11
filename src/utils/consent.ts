export type ConsentChoice = "granted" | "denied";

export interface StoredConsent {
  analytics: ConsentChoice;
  at: number;
}

export const CONSENT_COOKIE = "be-consent";
// v2: Google Analytics joined PostHog for audience measurement, so earlier choices are asked again.
export const CONSENT_VERSION = 2;
export const CONSENT_MAX_AGE_SECONDS = 182 * 24 * 60 * 60;

export function serializeConsent(analytics: ConsentChoice, at: number): string {
  return `v${CONSENT_VERSION}.${analytics}.${Math.floor(at / 1000)}`;
}

export function parseConsent(raw: string | undefined | null, now: number): StoredConsent | null {
  const m = raw?.match(/^v(\d+)\.(granted|denied)\.(\d+)$/);
  if (!m || Number(m[1]) !== CONSENT_VERSION) return null;
  const at = Number(m[3]) * 1000;
  if (now - at > CONSENT_MAX_AGE_SECONDS * 1000 || at > now + 60_000) return null;
  return { analytics: m[2] as ConsentChoice, at };
}

export function readCookie(cookieHeader: string, name: string): string | undefined {
  for (const part of cookieHeader.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return undefined;
}
