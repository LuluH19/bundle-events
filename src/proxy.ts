import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { authConfig } from "@/src/config/auth";
import { supabaseConfig } from "@/src/config/supabase";
import { authAvailable, hasSessionCookie, rememberFromCookie, sessionCookieOptions, sessionCookieWrite } from "@/src/lib/supabase/session";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  if (!authAvailable() || !hasSessionCookie(request.cookies.getAll().map((c) => c.name))) return response;

  const remember = rememberFromCookie(request.cookies.get(authConfig.rememberCookie)?.value);
  const supabase = createServerClient(supabaseConfig.url, supabaseConfig.anonKey, {
    cookieOptions: sessionCookieOptions,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, sessionCookieWrite(options, remember)));
      },
    },
  });

  await supabase.auth.getUser();
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon|images|ingest|robots\\.txt|sitemap\\.xml|llms\\.txt|manifest\\.webmanifest|opengraph-image|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
