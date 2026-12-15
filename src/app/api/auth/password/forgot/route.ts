import { after, type NextRequest } from "next/server";
import { authConfig } from "@/src/config";
import { supabaseConfig } from "@/src/config/supabase";
import { allowed, readAuthRequest, reply, tooMany } from "@/src/lib/auth-route";
import { sendAuthEmail } from "@/src/lib/email";
import { underDailyLimit } from "@/src/lib/rate-limit";
import { getSupabaseAdmin } from "@/src/lib/supabase/server";
import { isLoginToken, normalizeEmail, resetLink } from "@/src/utils/auth";

export async function POST(request: NextRequest) {
  const read = await readAuthRequest(request, authConfig.loginPerIp, "forgot");
  if (!read.ok) return read.response;

  const email = normalizeEmail(read.body.email);
  if (!email) return reply({ error: "invalid_email" }, 400);
  if (!allowed(`auth:forgot:email:${email}`, authConfig.loginPerEmail)) return tooMany();

  // After the answer, so that its duration does not tell whether the account exists.
  after(() => sendResetLink(email));

  return reply({ ok: true });
}

async function sendResetLink(email: string): Promise<void> {
  const { data, error } = await getSupabaseAdmin().auth.admin.generateLink({ type: "recovery", email });
  const token = data?.properties?.hashed_token;
  if (error || !isLoginToken(token)) return;
  // Own counter, and only for real accounts: requests for unknown addresses cannot use up the day's total.
  if (!(await underDailyLimit("auth-forgot", authConfig.dailyLoginLimit))) {
    console.error("[auth] reset email daily limit reached");
    return;
  }
  const sent = await sendAuthEmail(email, "reset", resetLink(supabaseConfig.siteUrl, token));
  if (!sent) console.error("[auth] reset email not sent");
}
