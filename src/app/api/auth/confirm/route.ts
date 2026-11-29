import { NextRequest, NextResponse } from "next/server";
import { authConfig } from "@/src/config";
import { getSupabaseSession } from "@/src/lib/supabase/session";
import { isLoginToken, sameOrigin } from "@/src/utils/auth";

export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null);
  const token = form?.get("jeton");
  const failed = new URL(authConfig.confirmPath, request.nextUrl.origin);
  failed.searchParams.set("erreur", "lien");

  if (!sameOrigin(request.headers.get("origin"), request.headers.get("host"))) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  if (!isLoginToken(token)) return NextResponse.redirect(failed, { status: 303 });

  const supabase = await getSupabaseSession();
  const { error } = supabase ? await supabase.auth.verifyOtp({ type: "email", token_hash: token }) : { error: true };
  if (error) return NextResponse.redirect(failed, { status: 303 });

  const home = new URL("/", request.nextUrl.origin);
  home.hash = "mes-voyages";
  return NextResponse.redirect(home, { status: 303 });
}
