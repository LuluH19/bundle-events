import type { NextRequest } from "next/server";
import { bundlesConfig } from "@/src/config";
import { allowRequest } from "@/src/lib/rate-limit";
import { getSupabaseAdmin } from "@/src/lib/supabase/server";
import { getCurrentUser } from "@/src/lib/supabase/session";
import { accountBundleStatus, type BundleOwnership } from "@/src/utils/account-bundle";
import { sameOrigin } from "@/src/utils/auth";
import { isUuid } from "@/src/utils/uuid";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ uuid: string }> };

const noStore = { "Cache-Control": "no-store" };

async function readOwnership(uuid: string): Promise<{ row: BundleOwnership | null; failed: boolean }> {
  const { data, error } = await getSupabaseAdmin().from("bundles").select("user_id, email").eq("uuid", uuid).maybeSingle();
  if (error) {
    console.error("[me/bundles/uuid] read failed:", error.message);
    return { row: null, failed: true };
  }
  return { row: (data as BundleOwnership | null) ?? null, failed: false };
}

export async function GET(_request: NextRequest, { params }: Ctx) {
  const { uuid } = await params;
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!isUuid(uuid)) return Response.json({ error: "not_found" }, { status: 404 });

  const { row, failed } = await readOwnership(uuid);
  if (failed) return Response.json({ error: "failed" }, { status: 500 });
  if (!row) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json(accountBundleStatus(row, user), { headers: noStore });
}

export async function POST(request: NextRequest, { params }: Ctx) {
  if (!sameOrigin(request.headers.get("origin"), request.headers.get("host"))) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  const { uuid } = await params;
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!isUuid(uuid)) return Response.json({ error: "not_found" }, { status: 404 });
  const { max, windowMs } = bundlesConfig.claimPerUser;
  if (!allowRequest(`bundles:claim:${user.id}`, max, windowMs)) return Response.json({ error: "too_many" }, { status: 429 });

  const { data, error } = await getSupabaseAdmin()
    .from("bundles")
    .update({ user_id: user.id })
    .eq("uuid", uuid)
    .is("user_id", null)
    .is("email", null)
    .select("uuid");
  if (error) {
    console.error("[me/bundles/uuid] claim failed:", error.message);
    return Response.json({ error: "failed" }, { status: 500 });
  }
  if (data && data.length > 0) return Response.json({ saved: true, claimable: false }, { headers: noStore });

  const { row, failed } = await readOwnership(uuid);
  if (failed) return Response.json({ error: "failed" }, { status: 500 });
  if (!row) return Response.json({ error: "not_found" }, { status: 404 });
  const status = accountBundleStatus(row, user);
  if (!status.saved) return Response.json({ error: "owned" }, { status: 409 });
  return Response.json(status, { headers: noStore });
}
