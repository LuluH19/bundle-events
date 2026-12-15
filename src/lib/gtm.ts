"use client";

import { redactLoginToken } from "@/src/utils/redact";

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

const GTM_ID_PATTERN = /^GTM-[A-Z0-9]+$/;
const GA_COOKIE = /^_g(a|id|at)(_|$)/;

let loaded = false;

// GTM reads consent commands only from an Arguments object, never from a plain array.
const gtag: (...args: unknown[]) => void = function () {
  // eslint-disable-next-line prefer-rest-params
  (window.dataLayer ??= []).push(arguments);
};

function hasLoginToken(url: string) {
  return url !== "" && redactLoginToken(url) !== url;
}

/** Loads Google Tag Manager (GA4), only called once the visitor accepts audience measurement. */
export function startGtm() {
  const id = process.env.GTM_ID;
  if (!id || !GTM_ID_PATTERN.test(id)) return;
  if (loaded) {
    gtag("consent", "update", { analytics_storage: "granted" });
    return;
  }
  // GA4 reads the full URL and referrer: never load it on a page that carries a login token.
  if (hasLoginToken(window.location.href) || hasLoginToken(document.referrer)) return;
  loaded = true;
  gtag("consent", "default", {
    analytics_storage: "granted",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  });
  window.dataLayer!.push({ "gtm.start": Date.now(), event: "gtm.js" });
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(id)}`;
  document.head.appendChild(script);
}

/** Stops GA4 storage and deletes its cookies, which Google sets on the parent domain. */
export function stopGtm() {
  if (loaded) gtag("consent", "update", { analytics_storage: "denied" });
  let domains: string[] | undefined;
  for (const part of document.cookie.split(";")) {
    const name = part.trim().split("=")[0];
    if (!GA_COOKIE.test(name)) continue;
    if (!domains) {
      const labels = window.location.hostname.split(".");
      domains = labels.slice(0, -1).map((_, i) => labels.slice(i).join("."));
    }
    document.cookie = `${name}=; Max-Age=0; Path=/`;
    for (const domain of domains) document.cookie = `${name}=; Max-Age=0; Path=/; Domain=.${domain}`;
  }
}
