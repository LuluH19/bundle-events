import type { NewsArticle, NewsBlock, NewsImage, NewsSource } from "@/src/types";
import { adminConfig } from "@/src/config/admin";
import { siteConfig } from "@/src/config/site";

export const NEWS_PATH = "/actualites";
export const NEWS_TITLE_MAX = 70;
export const NEWS_DESCRIPTION_MIN = 110;
export const NEWS_DESCRIPTION_MAX = 160;
export const NEWS_DEFAULT_AUTHOR = "Équipe Bundle Events";
export const NEWS_SLUG_MAX = 80;
export const NEWS_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const NEWS_IMAGE_ALT_MAX = 200;
export const NEWS_IMAGE_CAPTION_MAX = 300;
export const NEWS_IMAGE_CREDIT_MAX = 120;
const STORAGE_PATH = `/storage/v1/object/public/${adminConfig.newsImageBucket}/`;
const SAFE_PATH_RE = /^[A-Za-z0-9/_.-]+$/;

const isText = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const isSize = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0 && (v as number) <= 20_000;

/**
 * An image source is either a path under `public/` or a file of our `news-images` bucket. The server also
 * checks that the bucket URL is on our own Supabase host (`lib/news-images.ts`), and next.config.ts only
 * lets next/image load that host.
 */
export function isNewsImageSrc(src: string): boolean {
  if (src.length > 500 || src.includes("..")) return false;
  if (src.startsWith("/")) return !src.startsWith("//") && SAFE_PATH_RE.test(src);
  try {
    const u = new URL(src);
    return u.protocol === "https:" && !u.search && !u.hash && u.pathname.startsWith(STORAGE_PATH) && SAFE_PATH_RE.test(u.pathname);
  } catch {
    return false;
  }
}

function optionalText(v: unknown, max: number, label: string, where: string): string | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v !== "string" || v.trim().length > max) throw new Error(`${where}: ${label} de ${max} caractères au plus`);
  return v.trim() || undefined;
}

export function parseNewsImage(raw: unknown, where: string): NewsImage {
  const i = raw as Record<string, unknown>;
  if (!i || typeof i !== "object") throw new Error(`${where}: image manquante`);
  if (!isText(i.src) || !isNewsImageSrc(i.src)) throw new Error(`${where}: image à téléverser depuis l'admin (ou chemin de public/)`);
  if (!isText(i.alt) || i.alt.trim().length > NEWS_IMAGE_ALT_MAX) {
    throw new Error(`${where}: texte alternatif de l'image manquant ou plus long que ${NEWS_IMAGE_ALT_MAX} caractères`);
  }
  if (!isSize(i.width) || !isSize(i.height)) throw new Error(`${where}: dimensions de l'image invalides`);
  const caption = optionalText(i.caption, NEWS_IMAGE_CAPTION_MAX, "légende", where);
  const credit = optionalText(i.credit, NEWS_IMAGE_CREDIT_MAX, "crédit", where);
  return { src: i.src, alt: i.alt.trim(), width: i.width, height: i.height, ...(caption ? { caption } : {}), ...(credit ? { credit } : {}) };
}

function parseBlock(raw: unknown, where: string): NewsBlock {
  const b = raw as Record<string, unknown>;
  if (b?.type === "h2" || b?.type === "p") {
    if (!isText(b.text)) throw new Error(`${where}: bloc ${b.type} sans texte`);
    return { type: b.type, text: b.text };
  }
  if (b?.type === "ul") {
    if (!Array.isArray(b.items) || b.items.length === 0 || !b.items.every(isText)) {
      throw new Error(`${where}: liste vide ou invalide`);
    }
    return { type: "ul", items: b.items };
  }
  if (b?.type === "img") return { type: "img", image: parseNewsImage(b.image, where) };
  throw new Error(`${where}: type de bloc inconnu`);
}

function parseSource(raw: unknown, where: string): NewsSource {
  const s = raw as Record<string, unknown>;
  if (!isText(s?.title) || !isText(s?.publisher) || !isText(s?.url)) throw new Error(`${where}: source incomplète`);
  if (!/^https:\/\//.test(s.url)) throw new Error(`${where}: l'URL de source doit être en https`);
  return { title: s.title, publisher: s.publisher, url: s.url };
}

export function parseNewsArticle(raw: unknown, file = "article"): NewsArticle {
  const a = raw as Record<string, unknown>;
  if (!a || typeof a !== "object") throw new Error(`${file}: JSON invalide`);
  if (!isText(a.slug) || !NEWS_SLUG_RE.test(a.slug) || a.slug.length > NEWS_SLUG_MAX) throw new Error(`${file}: slug invalide (minuscules, chiffres et tirets, ${NEWS_SLUG_MAX} caractères au plus)`);
  if (!isText(a.title) || a.title.length > NEWS_TITLE_MAX) throw new Error(`${file}: titre manquant ou plus long que ${NEWS_TITLE_MAX} caractères`);
  if (!isText(a.description) || a.description.length < NEWS_DESCRIPTION_MIN || a.description.length > NEWS_DESCRIPTION_MAX) {
    throw new Error(`${file}: description entre ${NEWS_DESCRIPTION_MIN} et ${NEWS_DESCRIPTION_MAX} caractères`);
  }
  if (!isText(a.publishedAt) || !ISO_DATE_RE.test(a.publishedAt)) throw new Error(`${file}: publishedAt au format AAAA-MM-JJ`);
  if (a.updatedAt !== undefined && (!isText(a.updatedAt) || !ISO_DATE_RE.test(a.updatedAt))) {
    throw new Error(`${file}: updatedAt au format AAAA-MM-JJ`);
  }
  if (!isText(a.author)) throw new Error(`${file}: auteur manquant`);
  if (!isText(a.lead)) throw new Error(`${file}: chapeau (lead) manquant`);
  if (!Array.isArray(a.tags) || !a.tags.every(isText)) throw new Error(`${file}: tags invalides`);
  if (!Array.isArray(a.blocks) || a.blocks.length === 0) throw new Error(`${file}: aucun bloc de contenu`);
  if (!Array.isArray(a.sources) || a.sources.length < 2) throw new Error(`${file}: au moins deux sources`);
  const blocks = a.blocks.map((b, i) => parseBlock(b, `${file} bloc ${i + 1}`));
  const cover = a.cover === undefined || a.cover === null ? undefined : parseNewsImage(a.cover, `${file} image en avant`);
  if (!blocks.some((b) => b.type === "h2")) throw new Error(`${file}: au moins un intertitre h2`);
  return {
    slug: a.slug,
    title: a.title,
    description: a.description,
    publishedAt: a.publishedAt,
    updatedAt: a.updatedAt as string | undefined,
    author: a.author,
    tags: a.tags,
    lead: a.lead,
    ...(cover ? { cover } : {}),
    blocks,
    sources: a.sources.map((s, i) => parseSource(s, `${file} source ${i + 1}`)),
  };
}

/** Slug from a title: accents removed, lower case, words joined by dashes. */
export function slugifyNewsTitle(title: string): string {
  return title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, NEWS_SLUG_MAX)
    .replace(/-+$/, "");
}

/** Today's date in Paris (AAAA-MM-JJ), the day an article with that `publishedAt` goes live. */
export function newsToday(now: Date = new Date()): string {
  // sv-SE formats as YYYY-MM-DD.
  return now.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
}

/** An article is visible from the day of its `publishedAt` (Paris time); a later date means it is scheduled. */
export function isNewsPublished(article: Pick<NewsArticle, "publishedAt">, today: string = newsToday()): boolean {
  return article.publishedAt <= today;
}

export function filterPublishedNews<T extends Pick<NewsArticle, "publishedAt">>(articles: T[], today: string = newsToday()): T[] {
  return articles.filter((a) => isNewsPublished(a, today));
}

export function sortNews(articles: NewsArticle[]): NewsArticle[] {
  return [...articles].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.slug.localeCompare(b.slug));
}

export function readingMinutes(article: NewsArticle): number {
  const words = [article.lead, ...article.blocks.flatMap((b) => (b.type === "ul" ? b.items : b.type === "img" ? [] : [b.text]))]
    .join(" ")
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}

export function formatNewsDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });
}

/** Absolute URL of an article image (paths under `public/` are made absolute). */
export function newsImageUrl(src: string, baseUrl: string = siteConfig.url): string {
  return src.startsWith("/") ? `${baseUrl}${src}` : src;
}

export function newsUrl(slug: string, baseUrl: string = siteConfig.url): string {
  return `${baseUrl}${NEWS_PATH}/${slug}`;
}

export function buildNewsArticleJsonLd(article: NewsArticle, baseUrl: string = siteConfig.url) {
  const url = newsUrl(article.slug, baseUrl);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "NewsArticle",
        "@id": `${url}#article`,
        mainEntityOfPage: url,
        headline: article.title,
        description: article.description,
        datePublished: article.publishedAt,
        dateModified: article.updatedAt ?? article.publishedAt,
        inLanguage: siteConfig.language,
        keywords: article.tags.join(", "),
        image: [...(article.cover ? [newsImageUrl(article.cover.src, baseUrl)] : []), `${url}/opengraph-image`],
        author: { "@type": "Organization", name: article.author, url: `${baseUrl}/` },
        publisher: { "@id": `${baseUrl}/#organization` },
        citation: article.sources.map((s) => s.url),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Accueil", item: `${baseUrl}/` },
          { "@type": "ListItem", position: 2, name: "Actualités", item: `${baseUrl}${NEWS_PATH}` },
          { "@type": "ListItem", position: 3, name: article.title, item: url },
        ],
      },
    ],
  };
}
