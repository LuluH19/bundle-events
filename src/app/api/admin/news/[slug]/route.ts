import type { NextRequest } from "next/server";
import { reply } from "@/src/lib/auth-route";
import { readArticle, requireAdminWrite } from "@/src/lib/admin-route";
import { deleteNews, isFileSlug, revalidateNews, updateNews } from "@/src/services/news-admin";
import { NEWS_SLUG_RE } from "@/src/utils/news";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ slug: string }> };

const STATUS = { exists: 409, not_found: 404, failed: 500 } as const;

export async function PUT(request: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  const gate = await requireAdminWrite(request);
  if (!gate.ok) return gate.response;
  if (!NEWS_SLUG_RE.test(slug)) return reply({ error: "not_found" }, 404);
  // Articles committed as files are changed through a pull request, not from the admin.
  if (isFileSlug(slug)) return reply({ error: "read_only" }, 409);
  const body = await readArticle(request);
  if (!body.ok) return body.response;
  // The slug is the public URL: it cannot change once published.
  if (body.article.slug !== slug) return reply({ error: "slug_mismatch" }, 400);

  const result = await updateNews(body.article, gate.admin.id);
  if (!result.ok) return reply({ error: result.error }, STATUS[result.error]);
  revalidateNews(slug);
  return reply({ slug });
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  const { slug } = await params;
  const gate = await requireAdminWrite(request);
  if (!gate.ok) return gate.response;
  if (!NEWS_SLUG_RE.test(slug)) return reply({ error: "not_found" }, 404);
  if (isFileSlug(slug)) return reply({ error: "read_only" }, 409);

  const result = await deleteNews(slug);
  if (!result.ok) return reply({ error: result.error }, STATUS[result.error]);
  revalidateNews(slug);
  return reply({ ok: true });
}
