import { NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/src/lib/supabase/server";
import { getCurrentUser } from "@/src/lib/supabase/session";
import { flushPostHogLogs, logBundleCreated } from "@/src/lib/posthog-logs";
import type { BundleSnapshot } from "@/src/types";

export async function POST(request: NextRequest) {
  let body: { data?: Partial<BundleSnapshot> };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const data = body?.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return Response.json({ error: "data is required" }, { status: 400 });
  }

  const user = await getCurrentUser();
  const supabase = getSupabaseAdmin();
  const { data: row, error } = await supabase
    .from("bundles")
    .insert({ data, user_id: user?.id ?? null })
    .select("uuid")
    .single();

  if (error) {
    console.error("[bundles] insert failed:", error.message);
    return Response.json({ error: "Database error" }, { status: 500 });
  }

  logBundleCreated();
  await flushPostHogLogs();

  return Response.json({ uuid: row.uuid }, { status: 201 });
}
