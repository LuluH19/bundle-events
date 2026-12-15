"use client";

import type { PostHog } from "posthog-js";
import {
  CONSENT_COOKIE,
  CONSENT_MAX_AGE_SECONDS,
  parseConsent,
  readCookie,
  serializeConsent,
  type ConsentChoice,
  type StoredConsent,
} from "@/src/utils/consent";
import { startGtm, stopGtm } from "@/src/lib/gtm";
import { redactEventUrls } from "@/src/utils/redact";

export const OPEN_CONSENT_EVENT = "be:open-consent";
const OPT_OUT_KEY_PREFIX = "__ph_opt_in_out_";

const listeners = new Set<() => void>();
let cached: StoredConsent | null | undefined;
let client: PostHog | null = null;
let loading: Promise<PostHog> | null = null;
let active = false;
let pending: Array<(ph: PostHog) => void> = [];
// Signed-in account id, kept in memory only: undefined until the session is known, null once signed out.
let account: string | null | undefined;

function loadPostHog(): Promise<PostHog> {
  if (client) return Promise.resolve(client);
  loading ??= import("posthog-js")
    .then((m) => {
      client = m.default;
      return client;
    })
    .catch((err) => {
      loading = null;
      throw err;
    });
  return loading;
}

// Aligns PostHog's identity with the session. Sends the account id only, never an email or pseudo.
function applyIdentity(ph: PostHog) {
  // reset() clears the shared opt-out record: never run it while opted out (consent withdrawn here or in another tab).
  if (account === undefined || ph.has_opted_out_capturing()) return;
  if (account === null) {
    if (ph._isIdentified()) ph.reset();
    return;
  }
  if (ph._isIdentified() && ph.get_distinct_id() === account) return;
  if (ph._isIdentified()) ph.reset();
  ph.identify(account);
}

/** Links this browser's PostHog person to the signed-in account (merges earlier anonymous events). Needs consent. */
export function identifyUser(userId: string) {
  if (!userId || account === userId) return;
  account = userId;
  if (active && client?.__loaded) applyIdentity(client);
}

/** Forgets the signed-in account: call on sign-out. Cancels an identify waiting for PostHog to load. */
export function resetUser() {
  account = null;
  if (active && client?.__loaded) applyIdentity(client);
}

export function captureEvent(event: string, properties?: Record<string, unknown>) {
  if (active && client?.__loaded) {
    client.capture(event, properties);
    return;
  }
  if (active) pending.push((ph) => ph.capture(event, properties));
}

export function captureException(error: unknown) {
  if (active && client?.__loaded) {
    client.captureException(error);
    return;
  }
  if (active) pending.push((ph) => ph.captureException(error));
}

export function getConsent(): StoredConsent | null {
  if (typeof document === "undefined") return null;
  if (cached === undefined) cached = parseConsent(readCookie(document.cookie, CONSENT_COOKIE), Date.now());
  return cached;
}

export function subscribeConsent(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setConsent(analytics: ConsentChoice) {
  const value = serializeConsent(analytics, Date.now());
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${CONSENT_COOKIE}=${value}; Max-Age=${CONSENT_MAX_AGE_SECONDS}; Path=/; SameSite=Lax${secure}`;
  cached = parseConsent(value, Date.now());
  if (analytics === "granted") startAnalytics();
  else stopAnalytics();
  listeners.forEach((l) => l());
}

export function openConsentSettings() {
  window.dispatchEvent(new Event(OPEN_CONSENT_EVENT));
}

export function startAnalytics() {
  startGtm();
  const token = process.env.POSTHOG_PROJECT_TOKEN;
  const host = process.env.POSTHOG_HOST;
  if (!token || !host) return;
  active = true;
  void loadPostHog()
    .then((posthog) => {
      if (!active) return;
      if (posthog.__loaded) {
        // Drop heatmap clicks buffered while consent was withdrawn.
        posthog.heatmaps?.getAndClearBuffer();
        posthog.opt_in_capturing();
      } else {
        // A refusal stored by PostHog on an earlier visit would start it opted out: be-consent is the source of truth.
        try {
          localStorage.removeItem(`${OPT_OUT_KEY_PREFIX}${token}`);
        } catch {}
        posthog.init(token, {
          api_host: "/ingest",
          ui_host: host.replace(".i.posthog.com", ".posthog.com"),
          defaults: "2026-05-30",
          capture_pageview: "history_change",
          capture_exceptions: true,
          capture_heatmaps: true,
          capture_dead_clicks: true,
          capture_performance: { web_vitals: true, network_timing: true },
          // Opting out also turns PostHog storage off and cancels its pending write, so withdrawn consent leaves no ph_* behind.
          opt_out_persistence_by_default: true,
          // Masks these URL parameters where before_send cannot reach: heatmap page keys and replay URLs.
          mask_personal_data_properties: true,
          custom_personal_data_properties: ["jeton", "email"],
          before_send: (event) => (event ? redactEventUrls(event) : event),
        });
        // Fallback when localStorage was unavailable above. init() defers the landing $pageview until opted in, so it is not lost.
        if (posthog.has_opted_out_capturing()) posthog.opt_in_capturing({ captureEventName: false });
      }
      applyIdentity(posthog);
      const queued = pending;
      pending = [];
      for (const fn of queued) fn(posthog);
    })
    .catch(() => {});
}

export function stopAnalytics() {
  stopGtm();
  active = false;
  pending = [];
  if (client?.__loaded) {
    // reset() clears the stored opt-out, so it must run before opt_out_capturing().
    client.reset();
    client.opt_out_capturing();
    client.heatmaps?.getAndClearBuffer();
    // Opted out, this stops the replay recorder and drops its buffer; opt_in_capturing() restarts it.
    client.sessionRecording?.startIfEnabledOrStop();
  }
  let domains: string[] | undefined;
  for (const part of document.cookie.split(";")) {
    const name = part.trim().split("=")[0];
    if (!name.startsWith("ph_")) continue;
    if (!domains) {
      const labels = window.location.hostname.split(".");
      domains = labels.slice(0, -1).map((_, i) => labels.slice(i).join("."));
    }
    document.cookie = `${name}=; Max-Age=0; Path=/`;
    // PostHog sets its cookie on the parent domain (cross_subdomain_cookie).
    for (const domain of domains) document.cookie = `${name}=; Max-Age=0; Path=/; Domain=.${domain}`;
  }
  // Keep __ph_opt_in_out_*: it is PostHog's record of the refusal, and without it the SDK captures again.
  // sessionStorage holds the tab's window and session ids (ph_<token>_window_id...), which opting out leaves behind.
  for (const name of ["localStorage", "sessionStorage"] as const) {
    try {
      const storage = globalThis[name];
      for (const key of Object.keys(storage)) {
        if (key.startsWith(OPT_OUT_KEY_PREFIX)) continue;
        if (key.startsWith("ph_") || key.startsWith("__ph")) storage.removeItem(key);
      }
    } catch {
      continue;
    }
  }
}
