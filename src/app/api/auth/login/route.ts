import type { NextRequest } from "next/server";
import { authConfig } from "@/src/config";
import { allowed, readAuthRequest, reply, tooMany } from "@/src/lib/auth-route";
import { getSupabaseSession } from "@/src/lib/supabase/session";
import { normalizeEmail } from "@/src/utils/auth";

const invalid = () => reply({ error: "invalid_credentials" }, 401);

export async function POST(request: NextRequest) {
  const read = await readAuthRequest(request, authConfig.signInPerIp, "login");
  if (!read.ok) return read.response;
  const { password, remember } = read.body;

  const email = normalizeEmail(read.body.email);
  if (!email || typeof password !== "string" || !password || password.length > authConfig.passwordMaxLength * 4) return invalid();
  if (!allowed(`auth:login:email:${email}`, authConfig.signInPerEmail)) return tooMany();

  const supabase = await getSupabaseSession(remember !== false);
  if (!supabase) return reply({ error: "unavailable" }, 503);
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return invalid();

  return reply({ ok: true });
}
