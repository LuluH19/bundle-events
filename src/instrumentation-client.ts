import { getConsent, startAnalytics } from "@/src/lib/consent";

if (process.env.NODE_ENV === "development" && (!process.env.POSTHOG_PROJECT_TOKEN || !process.env.POSTHOG_HOST)) {
  console.warn("POSTHOG_PROJECT_TOKEN or POSTHOG_HOST is missing: PostHog stays off.");
}

// Starts PostHog and Google Tag Manager, each only when its env vars are set.
if (getConsent()?.analytics === "granted") {
  startAnalytics();
}
