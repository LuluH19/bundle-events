import { NextRequest, NextResponse } from "next/server";
import { clearRememberCookie, getSupabaseSession } from "@/src/lib/supabase/session";
import { sameOrigin } from "@/src/utils/auth";

export async function POST(request: NextRequest) {
  if (!sameOrigin(request.headers.get("origin"), request.headers.get("host"))) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  const supabase = await getSupabaseSession();
  if (supabase) await supabase.auth.signOut();
  await clearRememberCookie();
  return NextResponse.redirect(new URL("/", request.nextUrl.origin), { status: 303 });
}
