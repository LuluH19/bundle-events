import type { NewsArticle, NewsImage } from "@/src/types";
import { NEWS_DEFAULT_AUTHOR } from "@/src/utils/news";

/** Editable form state of an article: lists are kept as raw text until the article is built. */
export interface ImageDraft {
  src: string;
  width: number;
  height: number;
  alt: string;
  caption: string;
  credit: string;
}
export type BlockDraft = { key: string; type: "h2" | "p" | "ul" | "img"; text: string; image: ImageDraft | null };
export type SourceDraft = { key: string; title: string; publisher: string; url: string };

export interface NewsDraft {
  slug: string;
  title: string;
  description: string;
  publishedAt: string;
  updatedAt: string;
  author: string;
  tags: string;
  lead: string;
  cover: ImageDraft | null;
  blocks: BlockDraft[];
  sources: SourceDraft[];
}

let seq = 0;
export const draftKey = () => `d${++seq}`;

export function todayInParis(now: Date = new Date()): string {
  // sv-SE formats as YYYY-MM-DD.
  return now.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
}

export const emptyBlock = (type: BlockDraft["type"]): BlockDraft => ({ key: draftKey(), type, text: "", image: null });

export function imageDraft(i: NewsImage): ImageDraft {
  return { src: i.src, width: i.width, height: i.height, alt: i.alt, caption: i.caption ?? "", credit: i.credit ?? "" };
}

function imageFromDraft(i: ImageDraft | null): Record<string, unknown> | null {
  if (!i) return null;
  return {
    src: i.src,
    width: i.width,
    height: i.height,
    alt: i.alt.trim(),
    ...(i.caption.trim() ? { caption: i.caption.trim() } : {}),
    ...(i.credit.trim() ? { credit: i.credit.trim() } : {}),
  };
}
export const emptySource = (): SourceDraft => ({ key: draftKey(), title: "", publisher: "", url: "" });

export function newDraft(today: string = todayInParis()): NewsDraft {
  return {
    slug: "",
    title: "",
    description: "",
    publishedAt: today,
    updatedAt: "",
    author: NEWS_DEFAULT_AUTHOR,
    tags: "",
    lead: "",
    cover: null,
    blocks: [emptyBlock("h2"), emptyBlock("p")],
    sources: [emptySource(), emptySource()],
  };
}

export function draftFromArticle(a: NewsArticle): NewsDraft {
  return {
    slug: a.slug,
    title: a.title,
    description: a.description,
    publishedAt: a.publishedAt,
    updatedAt: a.updatedAt ?? "",
    author: a.author,
    tags: a.tags.join(", "),
    lead: a.lead,
    cover: a.cover ? imageDraft(a.cover) : null,
    blocks: a.blocks.map((b) =>
      b.type === "img"
        ? { key: draftKey(), type: "img", text: "", image: imageDraft(b.image) }
        : { key: draftKey(), type: b.type, text: b.type === "ul" ? b.items.join("\n") : b.text, image: null },
    ),
    sources: a.sources.map((s) => ({ key: draftKey(), ...s })),
  };
}

/** Raw article object, to be checked by `parseNewsArticle` (in the form and again on the server). */
export function articleFromDraft(d: NewsDraft): Record<string, unknown> {
  const lines = (text: string) => text.split("\n").map((l) => l.trim()).filter(Boolean);
  return {
    slug: d.slug.trim(),
    title: d.title.trim(),
    description: d.description.trim(),
    publishedAt: d.publishedAt,
    ...(d.updatedAt ? { updatedAt: d.updatedAt } : {}),
    author: d.author.trim(),
    tags: d.tags.split(",").map((t) => t.trim()).filter(Boolean),
    lead: d.lead.trim(),
    ...(d.cover ? { cover: imageFromDraft(d.cover) } : {}),
    blocks: d.blocks.map((b) =>
      b.type === "img"
        ? { type: "img", image: imageFromDraft(b.image) }
        : b.type === "ul"
          ? { type: "ul", items: lines(b.text) }
          : { type: b.type, text: b.text.trim() },
    ),
    sources: d.sources
      .filter((s) => s.title.trim() || s.publisher.trim() || s.url.trim())
      .map((s) => ({ title: s.title.trim(), publisher: s.publisher.trim(), url: s.url.trim() })),
  };
}
