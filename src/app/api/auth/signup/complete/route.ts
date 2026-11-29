import type { NextRequest } from "next/server";
import { authConfig } from "@/src/config";
import { readAuthRequest, reply } from "@/src/lib/auth-route";
import { getSupabaseAdmin } from "@/src/lib/supabase/server";
import { getSupabaseSession } from "@/src/lib/supabase/session";
import { isLoginToken, normalizeEmail, normalizePseudo } from "@/src/utils/auth";
import { isStrongPassword } from "@/src/utils/password";

export async function POST(request: NextRequest) {
  const read = await readAuthRequest(request, authConfig.signInPerIp, "signup-complete");
  if (!read.ok) return read.response;
  const { jeton, password, remember } = read.body;

  if (!isLoginToken(jeton)) return reply({ error: "link" }, 400);
  const pseudo = normalizePseudo(read.body.pseudo);
  if (!pseudo) return reply({ error: "invalid_pseudo" }, 400);
  if (!isStrongPassword(password, { email: normalizeEmail(read.body.email), pseudo })) {
    return reply({ error: "weak_password" }, 400);
  }

  const supabase = await getSupabaseSession(remember !== false);
  if (!supabase) return reply({ error: "unavailable" }, 503);
  const { data, error } = await supabase.auth.verifyOtp({ type: "email", token_hash: jeton });
  if (error || !data.user) return reply({ error: "link" }, 400);

  if (!isStrongPassword(password, { email: data.user.email, pseudo })) {
    await supabase.auth.signOut();
    return reply({ error: "weak_password" }, 400);
  }

  const { error: updateError } = await getSupabaseAdmin().auth.admin.updateUserById(data.user.id, {
    password,
    user_metadata: { pseudo },
    app_metadata: { password_set: true },
  });
  if (updateError) {
    console.error("[auth] signup completion failed:", updateError.message);
    await supabase.auth.signOut();
    return reply({ error: "failed" }, 500);
  }

  const { error: signInError } = await supabase.auth.signInWithPassword({ email: data.user.email ?? "", password });
  if (signInError) {
    console.error("[auth] sign-in after signup failed:", signInError.message);
    return reply({ error: "failed" }, 500);
  }

  return reply({ ok: true });
}
