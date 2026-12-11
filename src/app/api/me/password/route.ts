import type { NextRequest } from "next/server";
import { authConfig } from "@/src/config";
import { allowed, reply, tooMany } from "@/src/lib/auth-route";
import { passwordMatches } from "@/src/lib/supabase/password-check";
import { getSupabaseAdmin } from "@/src/lib/supabase/server";
import { getCurrentUser, getSupabaseSession } from "@/src/lib/supabase/session";
import { sameOrigin } from "@/src/utils/auth";
import { isSamePassword, isStrongPassword } from "@/src/utils/password";
import { readJsonBody } from "@/src/utils/request-body";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!sameOrigin(request.headers.get("origin"), request.headers.get("host"))) return reply({ error: "forbidden" }, 403);
  const user = await getCurrentUser();
  if (!user?.email) return reply({ error: "unauthorized" }, 401);
  if (!allowed(`auth:login:email:${user.email}`, authConfig.signInPerEmail)) return tooMany();

  const read = await readJsonBody(request, authConfig.maxBodyBytes);
  if (!read.ok) return reply({ error: "invalid" }, read.status);
  const { current, password } = (read.body ?? {}) as { current?: unknown; password?: unknown };

  if (user.hasPassword) {
    if (typeof current !== "string" || !current || !(await passwordMatches(user.email, current))) {
      return reply({ error: "wrong_password" }, 400);
    }
    if (isSamePassword(current, password)) return reply({ error: "same_password" }, 400);
  }
  if (!isStrongPassword(password, { email: user.email, pseudo: user.pseudo })) return reply({ error: "weak_password" }, 400);

  const { error } = await getSupabaseAdmin().auth.admin.updateUserById(user.id, {
    password,
    app_metadata: { password_set: true },
  });
  if (error?.code === "same_password") return reply({ error: "same_password" }, 400);
  if (error) {
    console.error("[me/password] update failed:", error.message);
    return reply({ error: "failed" }, 500);
  }

  const session = await getSupabaseSession();
  const signIn = session ? await session.auth.signInWithPassword({ email: user.email, password }) : null;
  if (!signIn || signIn.error) {
    console.error("[me/password] sign-in after change failed:", signIn?.error?.message ?? "no session client");
    return reply({ error: "failed" }, 500);
  }
  return reply({ ok: true });
}
