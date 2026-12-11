export const legalConfig = {
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL || "contact@bundleevent.me",
  updatedAt: "2026-12-11",
  accountInactiveYears: 3,
  bundleRetentionYears: 3,
  sessionDays: 30,
  consentMonths: 6,
} as const;
