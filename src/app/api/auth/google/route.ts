import { NextResponse, type NextRequest } from "next/server";
import { authConfig } from "@/src/config/auth";
import { allowed, reply } from "@/src/lib/auth-route";
import { googleAuthAvailable, startGoogleFlow } from "@/src/lib/google-oauth";
import { clientIp } from "@/src/lib/rate-limit";
import { safeReturnPath, sameOrigin } from "@/src/utils/auth";

export async function POST(request: NextRequest) {
  if (!sameOrigin(request.headers.get("origin"), request.headers.get("host"))) return reply({ error: "forbidden" }, 403);

  const { origin } = request.nextUrl;
  const failed = () => NextResponse.redirect(new URL(authConfig.googleErrorPath, origin), { status: 303 });
  if (!googleAuthAvailable() || !allowed(`auth:google:ip:${clientIp(request)}`, authConfig.signInPerIp)) return failed();

  const body = await request.text().catch(() => "");
  const form = new URLSearchParams(body.length > authConfig.maxBodyBytes ? "" : body);
  const url = await startGoogleFlow(origin, { remember: form.get("remember") !== "0", next: safeReturnPath(form.get("next")) });
  return NextResponse.redirect(url, { status: 303 });
}
