import "server-only";
import { revalidatePath, revalidateTag } from "next/cache";
import { adminConfig } from "@/src/config";
import { getSupabaseAdmin } from "@/src/lib/supabase/server";
import type { NewsArticle } from "@/src/types";
import { NEWS_PATH } from "@/src/utils/news";
import { getFileNews, parseDbNewsRows, type DbNewsRow } from "@/src/services/news";

export type NewsWriteResult = { ok: true } | { ok: false; error: "exists" | "not_found" | "failed" };

export interface AdminNewsItem {
  article: NewsArticle;
  source: "admin" | "file";
  updatedAt?: string;
}

const table = () => getSupabaseAdmin().from(adminConfig.newsTable);

export function isFileSlug(slug: string): boolean {
  return getFileNews().some((a) => a.slug === slug);
}

/** Every article for the admin list, uncached. `dbError` is set when the database cannot be read. */
export async function listAdminNews(): Promise<{ items: AdminNewsItem[]; dbError: boolean }> {
  const files: AdminNewsItem[] = getFileNews().map((article) => ({ article, source: "file" }));
  const { data, error } = await table().select("slug, data, created_at, updated_at").order("published_at", { ascending: false });
  if (error) {
    console.error("[admin/news] list failed:", error.message);
    return { items: files, dbError: true };
  }
  const rows = (data ?? []) as DbNewsRow[];
  const updated = new Map(rows.map((r) => [r.slug, r.updated_at]));
  const db: AdminNewsItem[] = parseDbNewsRows(rows).map((article) => ({ article, source: "admin", updatedAt: updated.get(article.slug) }));
  const items = [...db, ...files].sort((a, b) => b.article.publishedAt.localeCompare(a.article.publishedAt) || a.article.slug.localeCompare(b.article.slug));
  return { items, dbError: false };
}

export async function getAdminNews(slug: string): Promise<NewsArticle | null> {
  const { data, error } = await table().select("slug, data, created_at, updated_at").eq("slug", slug).maybeSingle();
  if (error) {
    console.error("[admin/news] read failed:", error.message);
    return null;
  }
  return data ? (parseDbNewsRows([data as DbNewsRow])[0] ?? null) : null;
}

export async function createNews(article: NewsArticle, userId: string): Promise<NewsWriteResult> {
  if (isFileSlug(article.slug)) return { ok: false, error: "exists" };
  const { error } = await table().insert({
    slug: article.slug,
    data: article,
    published_at: article.publishedAt,
    created_by: userId,
    updated_by: userId,
  });
  if (error) {
    // 23505: unique_violation on the primary key.
    if (error.code === "23505") return { ok: false, error: "exists" };
    console.error("[admin/news] insert failed:", error.message);
    return { ok: false, error: "failed" };
  }
  return { ok: true };
}

export async function updateNews(article: NewsArticle, userId: string): Promise<NewsWriteResult> {
  const { data, error } = await table()
    .update({ data: article, published_at: article.publishedAt, updated_by: userId, updated_at: new Date().toISOString() })
    .eq("slug", article.slug)
    .select("slug");
  if (error) {
    console.error("[admin/news] update failed:", error.message);
    return { ok: false, error: "failed" };
  }
  return data && data.length > 0 ? { ok: true } : { ok: false, error: "not_found" };
}

export async function deleteNews(slug: string): Promise<NewsWriteResult> {
  const { data, error } = await table().delete().eq("slug", slug).select("slug");
  if (error) {
    console.error("[admin/news] delete failed:", error.message);
    return { ok: false, error: "failed" };
  }
  return data && data.length > 0 ? { ok: true } : { ok: false, error: "not_found" };
}

/** Public pages, share images and the sitemap pick up the change on their next visit. */
export function revalidateNews(slug: string) {
  revalidateTag(adminConfig.newsCacheTag, { expire: 0 });
  revalidatePath(NEWS_PATH);
  revalidatePath(`${NEWS_PATH}/${slug}`);
  revalidatePath(`${NEWS_PATH}/[slug]`, "page");
  revalidatePath("/sitemap.xml");
}
