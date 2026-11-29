import { NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/src/lib/supabase/server";
import type { BundleSnapshot } from "@/src/types";
import { RECAP_EMAIL_SAMPLE, RECAP_EMAIL_SAMPLE_UUID } from "@/src/utils/constants/recap-email-sample";
import { buildTripRecap, recapEmailHtml, recapEmailSubject, recapEmailText } from "@/src/utils/trip-recap-email";
import { isUuid } from "@/src/utils/uuid";

export const dynamic = "force-dynamic";

async function readSnapshot(uuid: string | null): Promise<{ uuid: string; data: BundleSnapshot } | null> {
  if (!uuid) return { uuid: RECAP_EMAIL_SAMPLE_UUID, data: RECAP_EMAIL_SAMPLE };
  if (!isUuid(uuid)) return null;
  const { data } = await getSupabaseAdmin().from("bundles").select("data").eq("uuid", uuid).maybeSingle();
  return data ? { uuid, data: data.data as BundleSnapshot } : null;
}

export async function GET(request: NextRequest) {
  if (process.env.NODE_ENV === "production") return new Response("Not found", { status: 404 });
  const sp = request.nextUrl.searchParams;
  const found = await readSnapshot(sp.get("uuid"));
  if (!found) return new Response("Bundle not found", { status: 404 });
  const recap = buildTripRecap(found.data, request.nextUrl.origin, found.uuid);
  if (sp.get("format") === "text") {
    return new Response(`Objet : ${recapEmailSubject(recap)}\n\n${recapEmailText(recap)}`, {
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  return new Response(recapEmailHtml(recap), { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
