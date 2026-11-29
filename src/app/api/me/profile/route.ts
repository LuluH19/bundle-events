import type { NextRequest } from "next/server";
import { authConfig } from "@/src/config";
import { allowed, reply, tooMany } from "@/src/lib/auth-route";
import { getSupabaseAdmin } from "@/src/lib/supabase/server";
import { getCurrentUser } from "@/src/lib/supabase/session";
import { normalizePseudo, sameOrigin } from "@/src/utils/auth";
import { readJsonBody } from "@/src/utils/request-body";

export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest) {
  if (!sameOrigin(request.headers.get("origin"), request.headers.get("host"))) return reply({ error: "forbidden" }, 403);
  const user = await getCurrentUser();
  if (!user) return reply({ error: "unauthorized" }, 401);
  if (!allowed(`profile:${user.id}`, authConfig.profileUpdatesPerUser)) return tooMany();

  const read = await readJsonBody(request, authConfig.maxBodyBytes);
  if (!read.ok) return reply({ error: "invalid" }, read.status);
  const pseudo = normalizePseudo((read.body as { pseudo?: unknown } | null)?.pseudo);
  if (!pseudo) return reply({ error: "invalid_pseudo" }, 400);

  const { error } = await getSupabaseAdmin().auth.admin.updateUserById(user.id, { user_metadata: { pseudo } });
  if (error) {
    console.error("[me/profile] update failed:", error.message);
    return reply({ error: "failed" }, 500);
  }
  return reply({ pseudo });
}
