export function redactLoginToken(url: string): string;
export function redactLoginToken(url: string | null | undefined): string | null | undefined;
export function redactLoginToken(url: string | null | undefined) {
  return typeof url === "string" ? url.replace(/([?&#](?:jeton|email)=)[^&#]*/gi, "$1masque") : url;
}
