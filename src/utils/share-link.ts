const LOCAL_URL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\/?$/i;

export function shareBaseUrl(configuredUrl: string | undefined, origin: string): string {
  const configured = configuredUrl?.trim();
  const base = configured && !LOCAL_URL.test(configured) ? configured : origin;
  return base.replace(/\/+$/, "");
}

export function tripShareLink(bundleId: string, base: string): string {
  return base ? `${base}/${bundleId}/reserver` : "";
}
