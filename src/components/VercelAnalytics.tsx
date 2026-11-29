"use client";

import { Analytics } from "@vercel/analytics/next";
import { redactLoginToken } from "@/src/utils/redact";

export function VercelAnalytics() {
  return <Analytics beforeSend={(event) => ({ ...event, url: redactLoginToken(event.url) })} />;
}
