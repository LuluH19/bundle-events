export function redactLoginToken(url: string): string;
export function redactLoginToken(url: string | null | undefined): string | null | undefined;
export function redactLoginToken(url: string | null | undefined) {
  return typeof url === "string" ? url.replace(/([?&#](?:jeton|email)=)[^&#]*/gi, "$1masque") : url;
}

type EventFields = Record<string, unknown> | undefined;

function redactStrings(fields: EventFields) {
  if (!fields) return;
  for (const [key, value] of Object.entries(fields)) if (typeof value === "string") fields[key] = redactLoginToken(value);
}

/**
 * Masks `jeton` and `email` URL parameters in the top-level strings of a PostHog event: its properties
 * (`$current_url`, `$session_entry_url`...) and the person properties sent with it
 * (`$set`, `$set_once`, where `$initial_current_url` lands on `$identify`). Nested URLs (heatmap page
 * keys, replay) are masked by the SDK through `custom_personal_data_properties` (`lib/consent.ts`).
 */
export function redactEventUrls<T extends { properties?: EventFields; $set?: EventFields; $set_once?: EventFields }>(event: T): T {
  redactStrings(event.properties);
  redactStrings(event.$set);
  redactStrings(event.$set_once);
  return event;
}
