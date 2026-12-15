import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { googleAuthConfig } from "@/src/config/google-auth";
import { authAvailable, baseCookieOptions } from "@/src/lib/supabase/session";
import { safeReturnPath } from "@/src/utils/auth";

export interface GoogleFlow {
  state: string;
  nonce: string;
  verifier: string;
  remember: boolean;
  next: string;
}

const token = () => randomBytes(32).toString("base64url");
const sha256 = (value: string) => createHash("sha256").update(value);
const redirectUri = (origin: string) => `${origin}/api/auth/google/callback`;

export function googleAuthAvailable(): boolean {
  return Boolean(authAvailable() && googleAuthConfig.clientId && googleAuthConfig.clientSecret);
}

export async function startGoogleFlow(origin: string, choice: { remember: boolean; next: string }): Promise<string> {
  const flow: GoogleFlow = { state: token(), nonce: token(), verifier: token(), ...choice };
  (await cookies()).set(googleAuthConfig.flowCookie, JSON.stringify(flow), { ...baseCookieOptions, maxAge: googleAuthConfig.flowMaxAgeSeconds });

  const url = new URL(googleAuthConfig.authorizeUrl);
  url.search = new URLSearchParams({
    client_id: googleAuthConfig.clientId,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: "openid email profile",
    state: flow.state,
    nonce: sha256(flow.nonce).digest("hex"),
    code_challenge: sha256(flow.verifier).digest("base64url"),
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return url.toString();
}

export async function takeGoogleFlow(state: string | null): Promise<GoogleFlow | null> {
  const store = await cookies();
  const raw = store.get(googleAuthConfig.flowCookie)?.value;
  store.set(googleAuthConfig.flowCookie, "", { ...baseCookieOptions, maxAge: 0 });
  if (!raw || !state) return null;
  try {
    const flow = JSON.parse(raw) as Partial<GoogleFlow>;
    if (!flow.state || !flow.nonce || !flow.verifier || flow.state !== state) return null;
    return { state, nonce: flow.nonce, verifier: flow.verifier, remember: flow.remember !== false, next: safeReturnPath(flow.next) };
  } catch {
    return null;
  }
}

export async function exchangeGoogleCode(origin: string, code: string, verifier: string): Promise<{ idToken: string; accessToken?: string }> {
  const res = await fetch(googleAuthConfig.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: googleAuthConfig.clientId,
      client_secret: googleAuthConfig.clientSecret,
      redirect_uri: redirectUri(origin),
      code,
      code_verifier: verifier,
    }).toString(),
    cache: "no-store",
    signal: AbortSignal.timeout(googleAuthConfig.timeoutMs),
  });
  if (!res.ok) throw new Error(`token exchange failed: ${res.status}`);
  const json = (await res.json()) as { id_token?: unknown; access_token?: unknown };
  if (typeof json.id_token !== "string") throw new Error("token exchange returned no id_token");
  return { idToken: json.id_token, accessToken: typeof json.access_token === "string" ? json.access_token : undefined };
}
