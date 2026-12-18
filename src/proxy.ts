import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { authConfig } from "@/src/config/auth";
import { supabaseConfig } from "@/src/config/supabase";
import { authAvailable, hasSessionCookie, rememberFromCookie, sessionCookieOptions, sessionCookieWrite } from "@/src/lib/supabase/session";
import { stripTrailingSlash } from "@/src/utils/seo";

const PUBLIC_STATELESS_API_RE =
  /^\/api\/(events|trains|buses|flights|hotels|prices|stations|transit|booking)(\/|$)/;

/**
 * `/ingest` is rewritten to PostHog (next.config.ts). It is on our domain, so the browser attaches the
 * session cookie, and the Referer may hold a sign-up or reset token: none of them may leave our server.
 */
function withoutPrivateHeaders(request: NextRequest) {
  const headers = new Headers(request.headers);
  for (const name of ["cookie", "authorization", "referer"]) headers.delete(name);
  return NextResponse.next({ request: { headers } });
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (/^\/ingest(\/|$)/.test(pathname)) return withoutPrivateHeaders(request);

  const canonicalPath = stripTrailingSlash(pathname);
  if (canonicalPath !== null) {
    // Use a plain URL (not `nextUrl.clone()`) because NextURL preserves its internal trailing-slash state.
    const target = new URL(`${canonicalPath}${request.nextUrl.search}`, request.nextUrl.origin);
    return NextResponse.redirect(target, 308);
  }

  let response = NextResponse.next({ request });

  if (PUBLIC_STATELESS_API_RE.test(pathname)) return response;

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
    "/ingest/:path*",
    "/((?!_next/static|_next/image|favicon|images|robots\\.txt|sitemap\\.xml|llms\\.txt|manifest\\.webmanifest|opengraph-image|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
