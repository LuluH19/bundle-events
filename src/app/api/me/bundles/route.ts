import { getSupabaseAdmin } from "@/src/lib/supabase/server";
import { getCurrentUser } from "@/src/lib/supabase/session";
import { mergeBundleSummaries } from "@/src/utils/account";
import type { BundleSummary } from "@/src/types";

const LIMIT = 100;
const COLUMNS = "uuid, data, created_at, updated_at";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const db = getSupabaseAdmin();
  const queries = [
    db.from("bundles").select(COLUMNS).eq("user_id", user.id).order("updated_at", { ascending: false }).limit(LIMIT),
  ];
  if (user.email) {
    queries.push(db.from("bundles").select(COLUMNS).eq("email", user.email).order("updated_at", { ascending: false }).limit(LIMIT));
  }

  const results = await Promise.all(queries);
  const failed = results.find((r) => r.error);
  if (failed?.error) {
    console.error("[me/bundles] read failed:", failed.error.message);
    return Response.json({ error: "Database error" }, { status: 500 });
  }

  const bundles = mergeBundleSummaries(results.map((r) => (r.data ?? []) as BundleSummary[]), LIMIT);
  return Response.json({ bundles }, { headers: { "Cache-Control": "no-store" } });
}
