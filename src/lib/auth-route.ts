import "server-only";

import type { NextRequest } from "next/server";
import { authConfig } from "@/src/config";
import { allowRequest, clientIp } from "@/src/lib/rate-limit";
import { authAvailable } from "@/src/lib/supabase/session";
import { sameOrigin } from "@/src/utils/auth";
import { readJsonBody } from "@/src/utils/request-body";

export function reply(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export const tooMany = () => reply({ error: "too_many" }, 429);

type Rule = { max: number; windowMs: number };

export function allowed(key: string, rule: Rule): boolean {
  return allowRequest(key, rule.max, rule.windowMs);
}

export type AuthBody = { ok: true; body: Record<string, unknown> } | { ok: false; response: Response };

export async function readAuthRequest(request: NextRequest, ipRule: Rule, scope: string): Promise<AuthBody> {
  if (!authAvailable()) return { ok: false, response: reply({ error: "unavailable" }, 503) };
  if (!sameOrigin(request.headers.get("origin"), request.headers.get("host"))) {
    return { ok: false, response: reply({ error: "forbidden" }, 403) };
  }
  if (!allowed(`auth:${scope}:ip:${clientIp(request)}`, ipRule)) return { ok: false, response: tooMany() };
  const read = await readJsonBody(request, authConfig.maxBodyBytes);
  if (!read.ok) return { ok: false, response: reply({ error: "invalid" }, read.status) };
  const body = read.body && typeof read.body === "object" ? (read.body as Record<string, unknown>) : {};
  return { ok: true, body };
}
