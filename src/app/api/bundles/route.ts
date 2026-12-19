import { after, NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/src/lib/supabase/server";
import { getCurrentUser } from "@/src/lib/supabase/session";
import { flushPostHogLogs, logBundleCreated } from "@/src/lib/posthog-logs";
import { allowRequest, clientIp, underDailyLimit } from "@/src/lib/rate-limit";
import { bundlesConfig } from "@/src/config";
import { sameOrigin } from "@/src/utils/auth";
import { normalizeSavedAt, validateBundleData } from "@/src/utils/bundle-validation";
import { readJsonBody } from "@/src/utils/request-body";

const tooMany = () => Response.json({ error: "Too many bundles created, try again later" }, { status: 429 });

export async function POST(request: NextRequest) {
  if (!sameOrigin(request.headers.get("origin"), request.headers.get("host"))) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  const { max, windowMs } = bundlesConfig.createPerIp;
  if (!allowRequest(`bundles:create:${clientIp(request)}`, max, windowMs)) return tooMany();

  const read = await readJsonBody(request, bundlesConfig.maxBodyBytes);
  if (!read.ok) return Response.json({ error: read.error }, { status: read.status });

  const valid = validateBundleData((read.body as { data?: unknown } | null)?.data);
  if (!valid.ok) return Response.json({ error: valid.error }, { status: 400 });

  // Counted after validation: rejected requests do not use up the daily total.
  if (!(await underDailyLimit("bundles-create", bundlesConfig.dailyCreateLimit))) return tooMany();

  const user = await getCurrentUser();
  const supabase = getSupabaseAdmin();
  const { data: row, error } = await supabase
    .from("bundles")
    .insert({ data: { ...valid.data, savedAt: normalizeSavedAt(valid.data.savedAt, Date.now()) }, user_id: user?.id ?? null })
    .select("uuid")
    .single();

  if (error) {
    console.error("[bundles] insert failed:", error.message);
    return Response.json({ error: "Database error" }, { status: 500 });
  }

  logBundleCreated();
  const flush = () => Promise.resolve(flushPostHogLogs()).catch(() => {});
  try {
    after(flush);
  } catch {
    void flush();
  }

  return Response.json({ uuid: row.uuid }, { status: 201 });
}
