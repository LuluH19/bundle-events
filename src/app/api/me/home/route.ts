import type { NextRequest } from "next/server";
import { authConfig } from "@/src/config";
import type { HomeAddress } from "@/src/types";
import { allowRequest } from "@/src/lib/rate-limit";
import { getSupabaseAdmin } from "@/src/lib/supabase/server";
import { getCurrentUser, type CurrentUser } from "@/src/lib/supabase/session";
import { sameOrigin } from "@/src/utils/auth";
import { parseHomeAddress } from "@/src/utils/home-address";

export const dynamic = "force-dynamic";

type Guarded = { user: CurrentUser } | { response: Response };

async function guard(request: NextRequest): Promise<Guarded> {
  if (!sameOrigin(request.headers.get("origin"), request.headers.get("host"))) {
    return { response: Response.json({ error: "forbidden" }, { status: 403 }) };
  }
  const user = await getCurrentUser();
  if (!user) return { response: Response.json({ error: "unauthorized" }, { status: 401 }) };
  const { max, windowMs } = authConfig.homeUpdatesPerUser;
  if (!allowRequest(`home:${user.id}`, max, windowMs)) {
    return { response: Response.json({ error: "too_many" }, { status: 429 }) };
  }
  return { user };
}

async function saveHome(userId: string, home: HomeAddress | null): Promise<Response> {
  const { error } = await getSupabaseAdmin().auth.admin.updateUserById(userId, { user_metadata: { home } });
  if (error) {
    console.error("[me/home] update failed:", error.message);
    return Response.json({ error: "failed" }, { status: 500 });
  }
  return Response.json({ home }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: NextRequest) {
  const checked = await guard(request);
  if ("response" in checked) return checked.response;

  const raw = await request.text();
  if (raw.length > authConfig.maxBodyBytes) return Response.json({ error: "too_large" }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "invalid_home" }, { status: 400 });
  }
  const home = parseHomeAddress(body);
  if (!home) return Response.json({ error: "invalid_home" }, { status: 400 });
  return saveHome(checked.user.id, home);
}

export async function DELETE(request: NextRequest) {
  const checked = await guard(request);
  if ("response" in checked) return checked.response;
  return saveHome(checked.user.id, null);
}
