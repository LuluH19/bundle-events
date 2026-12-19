import { NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/src/lib/supabase/server";
import { getCurrentUser } from "@/src/lib/supabase/session";
import { allowRequest, clientIp } from "@/src/lib/rate-limit";
import { bundlesConfig } from "@/src/config";
import { sameOrigin } from "@/src/utils/auth";
import { normalizeSavedAt, validateBundleData } from "@/src/utils/bundle-validation";
import { readJsonBody } from "@/src/utils/request-body";
import { isUuid } from "@/src/utils/uuid";

type Ctx = { params: Promise<{ uuid: string }> };

export async function GET(_request: NextRequest, { params }: Ctx) {
  const { uuid } = await params;
  if (!isUuid(uuid)) {
    return Response.json({ error: "Bundle not found" }, { status: 404 });
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("bundles")
    .select("uuid, data, created_at, updated_at")
    .eq("uuid", uuid)
    .maybeSingle();

  if (error) {
    console.error("[bundles] read failed:", error.message);
    return Response.json({ error: "Database error" }, { status: 500 });
  }
  if (!data) {
    return Response.json({ error: "Bundle not found" }, { status: 404 });
  }

  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: NextRequest, { params }: Ctx) {
  if (!sameOrigin(request.headers.get("origin"), request.headers.get("host"))) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  const { uuid } = await params;
  if (!isUuid(uuid)) {
    return Response.json({ error: "Bundle not found" }, { status: 404 });
  }

  const { max, windowMs } = bundlesConfig.patchPerIp;
  if (!allowRequest(`bundles:patch:${clientIp(request)}`, max, windowMs)) {
    return Response.json({ error: "Too many updates, try again later" }, { status: 429 });
  }

  const read = await readJsonBody(request, bundlesConfig.maxBodyBytes);
  if (!read.ok) return Response.json({ error: read.error }, { status: read.status });

  const valid = validateBundleData((read.body as { data?: unknown } | null)?.data);
  if (!valid.ok) return Response.json({ error: valid.error }, { status: 400 });

  const supabase = getSupabaseAdmin();
  const { data: ownerRow, error: ownerError } = await supabase
    .from("bundles")
    .select("uuid, user_id")
    .eq("uuid", uuid)
    .maybeSingle();

  if (ownerError) {
    console.error("[bundles] read failed:", ownerError.message);
    return Response.json({ error: "Database error" }, { status: 500 });
  }
  if (!ownerRow) {
    return Response.json({ error: "Bundle not found" }, { status: 404 });
  }
  if (ownerRow.user_id) {
    const user = await getCurrentUser();
    if (!user || user.id !== ownerRow.user_id) {
      return Response.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  const now = Date.now();
  const savedAt = normalizeSavedAt(valid.data.savedAt, now);
  // `->>` compares text. The last clause lets a save through when the stored value is later than any
  // accepted one (or not a timestamp), so such a trip never stays locked.
  const { data: updated, error } = await supabase
    .from("bundles")
    .update({ data: { ...valid.data, savedAt } })
    .eq("uuid", uuid)
    .or(`data->>savedAt.is.null,data->>savedAt.lt.${savedAt},data->>savedAt.gt.${now + bundlesConfig.maxClockSkewMs}`)
    .select("uuid");

  if (error) {
    console.error("[bundles] update failed:", error.message);
    return Response.json({ error: "Database error" }, { status: 500 });
  }
  if (!updated?.length) {
    const { data: existing } = await supabase.from("bundles").select("uuid").eq("uuid", uuid).maybeSingle();
    if (existing) return Response.json({ ok: true, stale: true });
    return Response.json({ error: "Bundle not found" }, { status: 404 });
  }

  return Response.json({ ok: true });
}
