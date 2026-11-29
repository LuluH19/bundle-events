import { NextRequest } from "next/server";
import { authConfig } from "@/src/config";
import { supabaseConfig } from "@/src/config/supabase";
import { sendLoginEmail } from "@/src/lib/email";
import { allowRequest, clientIp, underDailyLimit } from "@/src/lib/rate-limit";
import { getSupabaseAdmin } from "@/src/lib/supabase/server";
import { authAvailable } from "@/src/lib/supabase/session";
import { confirmLink, isLoginToken, normalizeEmail } from "@/src/utils/auth";
import { readJsonBody } from "@/src/utils/request-body";

const tooMany = () => Response.json({ error: "too_many" }, { status: 429 });

export async function POST(request: NextRequest) {
  if (!authAvailable()) return Response.json({ error: "unavailable" }, { status: 503 });

  const ip = allowRequest(`auth:login:ip:${clientIp(request)}`, authConfig.loginPerIp.max, authConfig.loginPerIp.windowMs);
  if (!ip) return tooMany();

  const read = await readJsonBody(request, authConfig.maxBodyBytes);
  if (!read.ok) return Response.json({ error: "invalid" }, { status: read.status });

  const email = normalizeEmail((read.body as { email?: unknown } | null)?.email);
  if (!email) return Response.json({ error: "invalid_email" }, { status: 400 });

  if (!allowRequest(`auth:login:email:${email}`, authConfig.loginPerEmail.max, authConfig.loginPerEmail.windowMs)) {
    return tooMany();
  }
  if (!(await underDailyLimit("auth-login", authConfig.dailyLoginLimit))) return tooMany();

  const { data, error } = await getSupabaseAdmin().auth.admin.generateLink({ type: "magiclink", email });
  const token = data?.properties?.hashed_token;
  if (error || !isLoginToken(token)) {
    console.error("[auth] login link failed:", error?.message ?? "no token");
    return Response.json({ error: "failed" }, { status: 502 });
  }

  const isNew = data.properties.verification_type === "signup";
  const sent = await sendLoginEmail(email, confirmLink(supabaseConfig.siteUrl, token), isNew);
  if (!sent) return Response.json({ error: "email_failed" }, { status: 502 });

  return Response.json({ ok: true });
}
