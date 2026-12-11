import type { NextRequest } from "next/server";
import { authConfig } from "@/src/config";
import { readAuthRequest, reply } from "@/src/lib/auth-route";
import { passwordMatches } from "@/src/lib/supabase/password-check";
import { getSupabaseAdmin } from "@/src/lib/supabase/server";
import { getSupabaseSession } from "@/src/lib/supabase/session";
import { isLoginToken } from "@/src/utils/auth";
import { isStrongPassword } from "@/src/utils/password";

export async function POST(request: NextRequest) {
  const read = await readAuthRequest(request, authConfig.signInPerIp, "reset");
  if (!read.ok) return read.response;
  const { jeton, password, remember } = read.body;

  if (!isLoginToken(jeton)) return reply({ error: "link" }, 400);
  if (!isStrongPassword(password)) return reply({ error: "weak_password" }, 400);

  const supabase = await getSupabaseSession(remember !== false);
  if (!supabase) return reply({ error: "unavailable" }, 503);
  const { data, error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: jeton });
  if (error || !data.user) return reply({ error: "link" }, 400);

  if (!isStrongPassword(password, { email: data.user.email, pseudo: data.user.user_metadata?.pseudo })) {
    await supabase.auth.signOut();
    return reply({ error: "weak_password" }, 400);
  }

  if (data.user.email && (await passwordMatches(data.user.email, password))) {
    await supabase.auth.signOut();
    return reply({ error: "same_password_link" }, 400);
  }

  const { error: updateError } = await getSupabaseAdmin().auth.admin.updateUserById(data.user.id, {
    password,
    app_metadata: { password_set: true },
  });
  if (updateError?.code === "same_password") {
    await supabase.auth.signOut();
    return reply({ error: "same_password_link" }, 400);
  }
  if (updateError) {
    console.error("[auth] password reset failed:", updateError.message);
    await supabase.auth.signOut();
    return reply({ error: "failed" }, 500);
  }

  const { error: signInError } = await supabase.auth.signInWithPassword({ email: data.user.email ?? "", password });
  if (signInError) {
    console.error("[auth] sign-in after reset failed:", signInError.message);
    return reply({ error: "failed" }, 500);
  }

  return reply({ ok: true });
}
