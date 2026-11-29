import type { NextRequest } from "next/server";
import { authConfig } from "@/src/config";
import { supabaseConfig } from "@/src/config/supabase";
import { allowed, readAuthRequest, reply, tooMany } from "@/src/lib/auth-route";
import { sendAuthEmail } from "@/src/lib/email";
import { underDailyLimit } from "@/src/lib/rate-limit";
import { getSupabaseAdmin } from "@/src/lib/supabase/server";
import { isLoginToken, loginLink, normalizeEmail, signupLink } from "@/src/utils/auth";

export async function POST(request: NextRequest) {
  const read = await readAuthRequest(request, authConfig.loginPerIp, "signup");
  if (!read.ok) return read.response;

  const email = normalizeEmail(read.body.email);
  if (!email) return reply({ error: "invalid_email" }, 400);
  if (!allowed(`auth:signup:email:${email}`, authConfig.loginPerEmail)) return tooMany();
  if (!(await underDailyLimit("auth-login", authConfig.dailyLoginLimit))) return tooMany();

  const { data, error } = await getSupabaseAdmin().auth.admin.generateLink({ type: "magiclink", email });
  const token = data?.properties?.hashed_token;
  if (error || !isLoginToken(token)) {
    console.error("[auth] signup link failed:", error?.message ?? "no token");
    return reply({ error: "failed" }, 502);
  }

  const registered = data.user?.app_metadata?.password_set === true;
  const sent = registered
    ? await sendAuthEmail(email, "exists", loginLink(supabaseConfig.siteUrl))
    : await sendAuthEmail(email, "signup", signupLink(supabaseConfig.siteUrl, token, email));
  if (!sent) return reply({ error: "email_failed" }, 502);

  return reply({ ok: true });
}
