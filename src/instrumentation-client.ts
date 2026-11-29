import { getConsent, startAnalytics } from "@/src/lib/consent";

if (!process.env.POSTHOG_PROJECT_TOKEN || !process.env.POSTHOG_HOST) {
  if (process.env.NODE_ENV === "development") {
    console.warn("POSTHOG_PROJECT_TOKEN or POSTHOG_HOST is missing: analytics stay off.");
  }
} else if (getConsent()?.analytics === "granted") {
  startAnalytics();
}
