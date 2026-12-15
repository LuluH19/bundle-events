import { NextResponse, type NextRequest } from "next/server";
import { authConfig } from "@/src/config/auth";
import { allowed } from "@/src/lib/auth-route";
import { exchangeGoogleCode, googleAuthAvailable, takeGoogleFlow } from "@/src/lib/google-oauth";
import { clientIp } from "@/src/lib/rate-limit";
import { getSupabaseSession } from "@/src/lib/supabase/session";
import { normalizePseudo, pseudoPath } from "@/src/utils/auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  const go = (path: string) => NextResponse.redirect(new URL(path, origin), { status: 303 });

  const flow = await takeGoogleFlow(searchParams.get("state"));
  if (!flow || !googleAuthAvailable()) return go(authConfig.googleErrorPath);
  if (searchParams.get("error") === "access_denied") return go(flow.next === authConfig.signedInPath ? authConfig.loginPath : flow.next);
  const code = searchParams.get("code");
  if (!code || !allowed(`auth:google-callback:ip:${clientIp(request)}`, authConfig.signInPerIp)) return go(authConfig.googleErrorPath);

  try {
    const { idToken, accessToken } = await exchangeGoogleCode(origin, code, flow.verifier);
    const supabase = await getSupabaseSession(flow.remember);
    if (!supabase) return go(authConfig.googleErrorPath);
    const { data, error } = await supabase.auth.signInWithIdToken({ provider: "google", token: idToken, access_token: accessToken, nonce: flow.nonce });
    if (error || !data.user) throw new Error(error?.message ?? "no user");
    return go(normalizePseudo(data.user.user_metadata?.pseudo) ? flow.next : pseudoPath(flow.next));
  } catch (err) {
    console.error("[auth] google sign-in failed:", err instanceof Error ? err.message : err);
    return go(authConfig.googleErrorPath);
  }
}
