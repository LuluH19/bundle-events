import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { siteConfig } from "@/src/config";
import { getAllNews, getNewsBySlug } from "@/src/services/news";
import { formatNewsDate } from "@/src/utils/news";
import { IMAGE_MIME, readImageMeta } from "@/src/utils/image-meta";
import type { NewsImage } from "@/src/types";

export const alt = "Actualité Bundle Events";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export const revalidate = 3600;

export async function generateStaticParams() {
  return (await getAllNews()).map((a) => ({ slug: a.slug }));
}

/** The cover as a data URI, or null: only JPEG and PNG are drawn by ImageResponse, and a slow host falls back to the plain card. */
async function coverDataUri(cover: NewsImage | undefined): Promise<string | null> {
  if (!cover) return null;
  try {
    let bytes: Uint8Array;
    if (cover.src.startsWith("/")) {
      bytes = await readFile(join(process.cwd(), "public", cover.src));
    } else {
      const res = await fetch(cover.src, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) return null;
      bytes = new Uint8Array(await res.arrayBuffer());
    }
    const meta = readImageMeta(bytes);
    if (!meta || meta.kind === "webp") return null;
    return `data:${IMAGE_MIME[meta.kind]};base64,${Buffer.from(bytes).toString("base64")}`;
  } catch {
    return null;
  }
}

let starSrcPromise: Promise<string> | null = null;
function getStarSrc(): Promise<string> {
  if (!starSrcPromise) {
    starSrcPromise = readFile(join(process.cwd(), "public/favicon/logo-star-light.svg")).then(
      (star) => `data:image/svg+xml;base64,${star.toString("base64")}`
    );
  }
  return starSrcPromise;
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [article, starSrc] = await Promise.all([getNewsBySlug(slug), getStarSrc()]);
  const cover = await coverDataUri(article?.cover);

  if (article && cover) {
    return new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: siteConfig.themeColor }}>
          <img src={cover} width={size.width} height={size.height} alt="" style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", objectFit: "cover" }} />
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              height: "100%",
              display: "flex",
              flexDirection: "column",
              justifyContent: "flex-end",
              padding: "56px 72px",
              backgroundImage: "linear-gradient(180deg, rgba(22,21,58,0) 30%, rgba(22,21,58,0.85) 65%, rgba(22,21,58,0.95) 100%)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <img src={starSrc} width={44} height={44} alt="" />
              <div style={{ fontSize: 24, fontWeight: 700, color: "#F96C1A", letterSpacing: 3, textTransform: "uppercase" }}>Actualités</div>
            </div>
            <div style={{ marginTop: 16, fontSize: 56, fontWeight: 800, color: "#ffffff", lineHeight: 1.1, display: "flex" }}>{article.title}</div>
          </div>
        </div>
      ),
      size
    );
  }

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: siteConfig.themeColor,
          padding: "64px 80px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <img src={starSrc} width={84} height={84} alt="" />
          <div style={{ fontSize: 30, fontWeight: 700, color: "#F96C1A", letterSpacing: 4, textTransform: "uppercase" }}>Actualités</div>
        </div>
        <div style={{ fontSize: 64, fontWeight: 800, color: "#ffffff", lineHeight: 1.1, display: "flex" }}>
          {article?.title ?? siteConfig.name}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 28, color: "#c9c8e0" }}>
          <span>{article ? formatNewsDate(article.publishedAt) : ""}</span>
          <span style={{ color: "#ffffff", fontWeight: 700 }}>{siteConfig.name}</span>
        </div>
      </div>
    ),
    size
  );
}
