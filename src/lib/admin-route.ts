import "server-only";

import type { NextRequest } from "next/server";
import { adminConfig } from "@/src/config";
import { allowed, reply, tooMany } from "@/src/lib/auth-route";
import { authAvailable, getCurrentAdmin, type CurrentUser } from "@/src/lib/supabase/session";
import { sameOrigin } from "@/src/utils/auth";
import { readJsonBody } from "@/src/utils/request-body";
import { articleImagesAllowed } from "@/src/lib/news-images";
import { parseNewsArticle } from "@/src/utils/news";
import type { NewsArticle } from "@/src/types";

export type AdminGate = { ok: true; admin: CurrentUser } | { ok: false; response: Response };

/** Same origin, signed in with `app_metadata.role = "admin"`, under the write rate limit. */
type Rule = { max: number; windowMs: number };

export async function requireAdminWrite(request: NextRequest, rule: Rule = adminConfig.newsWritesPerUser, scope = "news"): Promise<AdminGate> {
  if (!authAvailable()) return { ok: false, response: reply({ error: "unavailable" }, 503) };
  if (!sameOrigin(request.headers.get("origin"), request.headers.get("host"))) {
    return { ok: false, response: reply({ error: "forbidden" }, 403) };
  }
  const admin = await getCurrentAdmin();
  if (!admin) return { ok: false, response: reply({ error: "forbidden" }, 403) };
  if (!allowed(`admin:${scope}:${admin.id}`, rule)) return { ok: false, response: tooMany() };
  return { ok: true, admin };
}

export type ArticleBody = { ok: true; article: NewsArticle } | { ok: false; response: Response };

export async function readArticle(request: NextRequest): Promise<ArticleBody> {
  const read = await readJsonBody(request, adminConfig.newsMaxBodyBytes);
  if (!read.ok) return { ok: false, response: reply({ error: read.status === 413 ? "too_large" : "invalid" }, read.status) };
  try {
    const article = parseNewsArticle(read.body, "article");
    if (!articleImagesAllowed(article)) throw new Error("article: les images doivent être téléversées depuis l'admin");
    return { ok: true, article };
  } catch (err) {
    // Only an admin reaches this point: the validation message helps them fix the form.
    return { ok: false, response: reply({ error: "invalid_article", message: err instanceof Error ? err.message : "" }, 400) };
  }
}
