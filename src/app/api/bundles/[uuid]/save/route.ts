import { NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/src/lib/supabase/server";
import { sendBundleLinkEmail } from "@/src/lib/email";
import { flushPostHogLogs, logBundleLinkEmailRequested } from "@/src/lib/posthog-logs";
import { allowRequest, clientIp } from "@/src/lib/rate-limit";
import type { BundleSnapshot } from "@/src/types";
import { isUuid } from "@/src/utils/uuid";

type Ctx = { params: Promise<{ uuid: string }> };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOO_MANY = { error: "Trop d'envois d'affilée. Réessaie dans quelques minutes." };

export async function POST(request: NextRequest, { params }: Ctx) {
  const { uuid } = await params;
  if (!isUuid(uuid)) {
    return Response.json({ error: "Bundle not found" }, { status: 404 });
  }

  if (!allowRequest(`bundle-email:ip:${clientIp(request)}`, 5, 10 * 60_000)) {
    return Response.json(TOO_MANY, { status: 429 });
  }

  let body: { email?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const email = (typeof body?.email === "string" ? body.email : "").trim().toLowerCase();
  if (email.length > 254 || !EMAIL_RE.test(email)) {
    return Response.json({ error: "Adresse email invalide" }, { status: 400 });
  }

  if (!allowRequest(`bundle-email:to:${email}`, 5, 60 * 60_000)) {
    return Response.json(TOO_MANY, { status: 429 });
  }

  const supabase = getSupabaseAdmin();

  const { data: existing, error: findError } = await supabase
    .from("bundles")
    .select("uuid, data")
    .eq("uuid", uuid)
    .maybeSingle();

  if (findError) {
    console.error("[bundles] read failed:", findError.message);
    return Response.json({ error: "Database error" }, { status: 500 });
  }
  if (!existing) {
    return Response.json({ error: "Bundle not found" }, { status: 404 });
  }

  const { error: updateError } = await supabase
    .from("bundles")
    .update({ email })
    .eq("uuid", uuid);

  if (updateError) {
    console.error("[bundles] email update failed:", updateError.message);
    return Response.json({ error: "Database error" }, { status: 500 });
  }

  const { link, sent, failed } = await sendBundleLinkEmail(email, uuid, existing.data as BundleSnapshot);

  logBundleLinkEmailRequested(sent);
  await flushPostHogLogs();

  return Response.json({ ok: true, link, sent, failed });
}
