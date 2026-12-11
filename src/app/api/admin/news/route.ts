import type { NextRequest } from "next/server";
import { reply } from "@/src/lib/auth-route";
import { readArticle, requireAdminWrite } from "@/src/lib/admin-route";
import { createNews, revalidateNews } from "@/src/services/news-admin";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const gate = await requireAdminWrite(request);
  if (!gate.ok) return gate.response;
  const body = await readArticle(request);
  if (!body.ok) return body.response;

  const result = await createNews(body.article, gate.admin.id);
  if (!result.ok) return reply({ error: result.error }, result.error === "exists" ? 409 : 500);
  revalidateNews(body.article.slug);
  return reply({ slug: body.article.slug }, 201);
}
