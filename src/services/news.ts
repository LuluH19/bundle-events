import "server-only";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { unstable_cache } from "next/cache";
import { adminConfig } from "@/src/config";
import { supabaseConfig } from "@/src/config/supabase";
import { getSupabaseAdmin } from "@/src/lib/supabase/server";
import type { NewsArticle } from "@/src/types";
import { filterPublishedNews, newsToday, parseNewsArticle, sortNews } from "@/src/utils/news";

export const NEWS_DIR = join(process.cwd(), "src/content/news");

export function loadNewsFrom(dir: string): NewsArticle[] {
  const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  const articles = files.map((f) => {
    const article = parseNewsArticle(JSON.parse(readFileSync(join(dir, f), "utf8")), f);
    if (`${article.slug}.json` !== f) throw new Error(`${f}: le nom du fichier doit être ${article.slug}.json`);
    return article;
  });
  return sortNews(articles);
}

let fileCache: NewsArticle[] | null = null;

/** Articles committed as JSON files in `src/content/news` (read-only from the admin). */
export function getFileNews(): NewsArticle[] {
  if (!fileCache) fileCache = loadNewsFrom(NEWS_DIR);
  return fileCache;
}

export function newsDbAvailable(): boolean {
  return Boolean(supabaseConfig.url && supabaseConfig.serviceRoleKey);
}

export interface DbNewsRow {
  slug: string;
  data: unknown;
  created_at: string;
  updated_at: string;
}

/** Rows that do not pass `parseNewsArticle` are logged and skipped, so one bad row never breaks the pages. */
export function parseDbNewsRows(rows: DbNewsRow[]): NewsArticle[] {
  const out: NewsArticle[] = [];
  for (const row of rows) {
    try {
      const article = parseNewsArticle(row.data, `news_articles:${row.slug}`);
      if (article.slug === row.slug) out.push(article);
      else console.error(`[news] news_articles:${row.slug}: slug différent dans data`);
    } catch (err) {
      console.error("[news]", err instanceof Error ? err.message : err);
    }
  }
  return out;
}

/** Articles written from the admin, straight from the database (no cache). Throws on a database error. */
export async function fetchDbNews(): Promise<NewsArticle[]> {
  const { data, error } = await getSupabaseAdmin()
    .from(adminConfig.newsTable)
    .select("slug, data, created_at, updated_at")
    .order("published_at", { ascending: false });
  if (error) throw new Error(`news_articles read failed: ${error.message}`);
  return parseDbNewsRows((data ?? []) as DbNewsRow[]);
}

// Throwing inside the cached function keeps a failed read out of the cache.
const cachedDbNews = unstable_cache(fetchDbNews, ["news-db"], { tags: [adminConfig.newsCacheTag], revalidate: 3600 });

/** File articles win on a slug clash: the admin refuses those slugs anyway. */
export function mergeNews(fileNews: NewsArticle[], dbNews: NewsArticle[]): NewsArticle[] {
  const taken = new Set(fileNews.map((a) => a.slug));
  return sortNews([...fileNews, ...dbNews.filter((a) => !taken.has(a.slug))]);
}

/** Every article, scheduled ones included: for the admin and slug checks, never for public pages. */
export async function getAllNewsWithScheduled(): Promise<NewsArticle[]> {
  const fileNews = getFileNews();
  if (!newsDbAvailable()) return fileNews;
  try {
    return mergeNews(fileNews, await cachedDbNews());
  } catch (err) {
    console.error("[news] database articles skipped:", err instanceof Error ? err.message : err);
    return fileNews;
  }
}

/** The articles the public can read: an article whose `publishedAt` is still in the future stays hidden. */
export async function getAllNews(now: Date = new Date()): Promise<NewsArticle[]> {
  return filterPublishedNews(await getAllNewsWithScheduled(), newsToday(now));
}

export async function getNewsBySlug(slug: string): Promise<NewsArticle | undefined> {
  return (await getAllNews()).find((a) => a.slug === slug);
}
