import "server-only";

import { randomUUID } from "node:crypto";
import { adminConfig } from "@/src/config";
import { supabaseConfig } from "@/src/config/supabase";
import { getSupabaseAdmin } from "@/src/lib/supabase/server";
import type { NewsArticle, NewsImage } from "@/src/types";
import { IMAGE_EXT, IMAGE_MIME, type ImageMeta } from "@/src/utils/image-meta";

const bucket = adminConfig.newsImageBucket;

/** Public URL prefix of our bucket: the only remote host an article image may use. */
export function newsImageBase(url: string = supabaseConfig.url): string {
  return `${url.replace(/\/+$/, "")}/storage/v1/object/public/${bucket}/`;
}

export function articleImages(article: NewsArticle): NewsImage[] {
  return [...(article.cover ? [article.cover] : []), ...article.blocks.flatMap((b) => (b.type === "img" ? [b.image] : []))];
}

/** Every image is a path under public/ or a file of our own bucket (not someone else's Supabase project). */
export function articleImagesAllowed(article: NewsArticle, base: string = newsImageBase()): boolean {
  return articleImages(article).every((i) => i.src.startsWith("/") || i.src.startsWith(base));
}

let bucketReady: Promise<void> | null = null;

/** Creates the public bucket on first upload, limited to the formats and size the route accepts. */
function ensureBucket(): Promise<void> {
  bucketReady ??= (async () => {
    const storage = getSupabaseAdmin().storage;
    const { data } = await storage.getBucket(bucket);
    if (data) return;
    const { error } = await storage.createBucket(bucket, {
      public: true,
      fileSizeLimit: adminConfig.newsImageMaxBytes,
      allowedMimeTypes: Object.values(IMAGE_MIME),
    });
    if (error && !/already exists/i.test(error.message)) throw new Error(`bucket ${bucket}: ${error.message}`);
  })().catch((err) => {
    bucketReady = null;
    throw err;
  });
  return bucketReady;
}

export function newsImagePath(meta: ImageMeta, now: Date = new Date()): string {
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${now.getUTCFullYear()}/${month}/${randomUUID()}.${IMAGE_EXT[meta.kind]}`;
}

export async function uploadNewsImage(bytes: Uint8Array, meta: ImageMeta): Promise<{ src: string } | null> {
  try {
    await ensureBucket();
    const path = newsImagePath(meta);
    const { error } = await getSupabaseAdmin()
      .storage.from(bucket)
      .upload(path, bytes, { contentType: IMAGE_MIME[meta.kind], cacheControl: "31536000", upsert: false });
    if (error) throw new Error(error.message);
    return { src: `${newsImageBase()}${path}` };
  } catch (err) {
    console.error("[admin/news/images] upload failed:", err instanceof Error ? err.message : err);
    return null;
  }
}
