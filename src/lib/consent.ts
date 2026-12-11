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
import { redactLoginToken } from "@/src/utils/redact";

const URL_PROPERTIES = ["$current_url", "$referrer", "$initial_current_url", "$initial_referrer", "$prev_pageview_pathname"];

export const OPEN_CONSENT_EVENT = "be:open-consent";

const listeners = new Set<() => void>();
let cached: StoredConsent | null | undefined;
let client: PostHog | null = null;
let loading: Promise<PostHog> | null = null;
let active = false;
let pending: Array<(ph: PostHog) => void> = [];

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

export function captureEvent(event: string, properties?: Record<string, unknown>) {
  if (client?.__loaded) {
    client.capture(event, properties);
    return;
  }
  if (active) pending.push((ph) => ph.capture(event, properties));
}

export function captureException(error: unknown) {
  if (client?.__loaded) {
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
        posthog.opt_in_capturing();
      } else {
        posthog.init(token, {
          api_host: "/ingest",
          ui_host: host.replace(".i.posthog.com", ".posthog.com"),
          defaults: "2026-05-30",
          capture_pageview: "history_change",
          capture_exceptions: true,
          capture_heatmaps: true,
          capture_dead_clicks: true,
          capture_performance: { web_vitals: true, network_timing: true },
          before_send: (event) => {
            if (!event?.properties) return event;
            for (const key of URL_PROPERTIES) {
              const value = event.properties[key];
              if (typeof value === "string") event.properties[key] = redactLoginToken(value);
            }
            return event;
          },
        });
      }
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
    client.opt_out_capturing();
    client.reset();
  }
  for (const part of document.cookie.split(";")) {
    const name = part.trim().split("=")[0];
    if (name.startsWith("ph_")) document.cookie = `${name}=; Max-Age=0; Path=/`;
  }
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith("ph_") || key.startsWith("__ph")) localStorage.removeItem(key);
  } catch {
    return;
  }
}
