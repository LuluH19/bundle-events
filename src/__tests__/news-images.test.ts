import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

const BASE = "https://projet.supabase.co/storage/v1/object/public/news-images/";
let admin: { id: string; isAdmin: boolean } | null = null;
const uploads: { kind: string; size: number }[] = [];

vi.mock("@/src/lib/supabase/session", () => ({
  authAvailable: () => true,
  getCurrentAdmin: async () => (admin?.isAdmin ? admin : null),
}));

vi.mock("@/src/lib/news-images", async (importActual) => {
  const actual = await importActual<typeof import("@/src/lib/news-images")>();
  return {
    ...actual,
    articleImagesAllowed: (a: Parameters<typeof actual.articleImagesAllowed>[0], base = BASE) => actual.articleImagesAllowed(a, base),
    uploadNewsImage: async (bytes: Uint8Array, meta: { kind: string }) => {
      uploads.push({ kind: meta.kind, size: bytes.length });
      return { src: `${BASE}2026/12/x.jpg` };
    },
  };
});

import { resetRateLimits } from "@/src/lib/rate-limit";
import { POST as uploadRoute } from "@/src/app/api/admin/news/images/route";
import { POST as createRoute } from "@/src/app/api/admin/news/route";
import { articleImages, articleImagesAllowed, newsImageBase } from "@/src/lib/news-images";
import { readImageMeta } from "@/src/utils/image-meta";
import { buildNewsArticleJsonLd, isNewsImageSrc, parseNewsArticle, readingMinutes } from "@/src/utils/news";
import { articleFromDraft, draftFromArticle } from "@/src/utils/news-draft";

vi.mock("@/src/services/news-admin", () => ({
  isFileSlug: () => false,
  createNews: async () => ({ ok: true }),
  revalidateNews: () => {},
}));

function pngHeader(w: number, h: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}

function jpegHeader(w: number, h: number): Uint8Array {
  // SOI, APP0 (length 16), SOF0 with height then width.
  const app0 = [0xff, 0xe0, 0x00, 0x10, ...new Array(14).fill(0)];
  const sof = [0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 0xff, w >> 8, w & 0xff, 0x03, ...new Array(9).fill(0)];
  return new Uint8Array([0xff, 0xd8, ...app0, ...sof]);
}

function webpHeader(kind: "VP8X" | "VP8 ", w: number, h: number): Uint8Array {
  const b = new Uint8Array(40);
  const enc = (s: string, at: number) => b.set([...s].map((c) => c.charCodeAt(0)), at);
  enc("RIFF", 0);
  enc("WEBP", 8);
  enc(kind, 12);
  if (kind === "VP8X") {
    b.set([(w - 1) & 0xff, ((w - 1) >> 8) & 0xff, ((w - 1) >> 16) & 0xff], 24);
    b.set([(h - 1) & 0xff, ((h - 1) >> 8) & 0xff, ((h - 1) >> 16) & 0xff], 27);
  } else {
    b.set([w & 0xff, (w >> 8) & 0x3f, h & 0xff, (h >> 8) & 0x3f], 26);
  }
  return b;
}

describe("readImageMeta", () => {
  it("lit le format et la taille depuis les octets", () => {
    expect(readImageMeta(pngHeader(1600, 900))).toEqual({ kind: "png", width: 1600, height: 900 });
    expect(readImageMeta(jpegHeader(2400, 1350))).toEqual({ kind: "jpeg", width: 2400, height: 1350 });
    expect(readImageMeta(webpHeader("VP8X", 1200, 630))).toEqual({ kind: "webp", width: 1200, height: 630 });
    expect(readImageMeta(webpHeader("VP8 ", 800, 600))).toEqual({ kind: "webp", width: 800, height: 600 });
  });

  it("refuse le SVG, le texte et les fichiers tronqués", () => {
    const text = (s: string) => new TextEncoder().encode(s);
    expect(readImageMeta(text('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'))).toBeNull();
    expect(readImageMeta(text("GIF89a......"))).toBeNull();
    expect(readImageMeta(new Uint8Array([0xff, 0xd8, 0xff]))).toBeNull();
    expect(readImageMeta(pngHeader(0, 10))).toBeNull();
  });
});

const image = { src: `${BASE}2026/12/a.jpg`, alt: "La scène du Hellfest", width: 1600, height: 900 };
const valid = {
  slug: "un-article",
  title: "Un titre court",
  description: "x".repeat(130),
  publishedAt: "2026-12-11",
  author: "Équipe Bundle Events",
  tags: [],
  lead: "Un chapeau.",
  cover: { ...image, credit: "Jean Photo" },
  blocks: [
    { type: "h2", text: "Intertitre" },
    { type: "img", image: { ...image, caption: "Le public" } },
    { type: "p", text: "Texte." },
  ],
  sources: [
    { title: "A", publisher: "P", url: "https://a.fr" },
    { title: "B", publisher: "Q", url: "https://b.fr" },
  ],
};

describe("images d'article", () => {
  it("accepte une image en avant et un bloc image", () => {
    const a = parseNewsArticle(valid);
    expect(a.cover).toEqual({ ...image, credit: "Jean Photo" });
    expect(a.blocks[1]).toEqual({ type: "img", image: { ...image, caption: "Le public" } });
    expect(readingMinutes(a)).toBe(1);
  });

  it("reste valide sans image en avant", () => {
    expect(parseNewsArticle({ ...valid, cover: undefined }).cover).toBeUndefined();
  });

  it.each([
    ["sans texte alternatif", { ...image, alt: " " }],
    ["en http", { ...image, src: image.src.replace("https", "http") }],
    ["hors du bucket", { ...image, src: "https://evil.example/photo.jpg" }],
    ["avec remontée de dossier", { ...image, src: `${BASE}../secret.jpg` }],
    ["chemin protocol-relative", { ...image, src: "//evil.example/a.jpg" }],
    ["en data URI", { ...image, src: "data:image/png;base64,AAAA" }],
    ["sans dimensions", { ...image, width: 0 }],
  ])("refuse une image %s", (_label, cover) => {
    expect(() => parseNewsArticle({ ...valid, cover })).toThrow();
  });

  it("refuse un bloc image vide", () => {
    expect(() => parseNewsArticle({ ...valid, blocks: [{ type: "h2", text: "T" }, { type: "img", image: null }] })).toThrow(/image manquante/);
  });

  it("accepte un chemin de public/", () => {
    expect(isNewsImageSrc("/images/news/hellfest.jpg")).toBe(true);
    expect(isNewsImageSrc("/images/news/a b.jpg")).toBe(false);
  });

  it("met l'image en avant en premier dans le JSON-LD", () => {
    const graph = buildNewsArticleJsonLd(parseNewsArticle(valid), "https://bundleevent.me")["@graph"];
    expect(graph[0].image).toEqual([image.src, "https://bundleevent.me/actualites/un-article/opengraph-image"]);
  });

  it("garde les images dans l'aller-retour formulaire", () => {
    const a = parseNewsArticle(valid);
    expect(parseNewsArticle(articleFromDraft(draftFromArticle(a)))).toEqual(a);
  });

  it("n'accepte que le bucket de notre propre projet Supabase", () => {
    const a = parseNewsArticle(valid);
    expect(newsImageBase("https://projet.supabase.co/")).toBe(BASE);
    expect(articleImages(a)).toHaveLength(2);
    expect(articleImagesAllowed(a, BASE)).toBe(true);
    expect(articleImagesAllowed(a, "https://autre.supabase.co/storage/v1/object/public/news-images/")).toBe(false);
  });
});

const upload = (body: BodyInit, origin = "http://localhost:3000") =>
  new NextRequest("http://localhost:3000/api/admin/news/images", { method: "POST", headers: { origin, host: "localhost:3000" }, body });
const form = (bytes: Uint8Array, type = "image/jpeg") => {
  const f = new FormData();
  f.append("file", new Blob([bytes as BlobPart], { type }), "image");
  return f;
};

describe("POST /api/admin/news/images", () => {
  beforeEach(() => {
    admin = { id: "admin-1", isAdmin: true };
    uploads.length = 0;
    resetRateLimits();
  });

  it("envoie une image valide et renvoie son adresse et sa taille", async () => {
    const res = await uploadRoute(upload(form(jpegHeader(1600, 900))));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ src: `${BASE}2026/12/x.jpg`, width: 1600, height: 900 });
    expect(uploads).toEqual([{ kind: "jpeg", size: expect.any(Number) }]);
  });

  it("refuse un compte non admin et une autre origine", async () => {
    admin = { id: "u", isAdmin: false };
    expect((await uploadRoute(upload(form(jpegHeader(10, 10))))).status).toBe(403);
    admin = { id: "admin-1", isAdmin: true };
    expect((await uploadRoute(upload(form(jpegHeader(10, 10)), "https://evil.example"))).status).toBe(403);
    expect(uploads).toEqual([]);
  });

  it("refuse un faux fichier image, même déclaré image/png", async () => {
    const svg = new TextEncoder().encode("<svg><script>alert(1)</script></svg>");
    const res = await uploadRoute(upload(form(svg, "image/png")));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_image" });
    expect(uploads).toEqual([]);
  });

  it("refuse un fichier trop lourd ou une image géante", async () => {
    const big = new Uint8Array(4_000_001);
    big.set(jpegHeader(100, 100));
    expect((await uploadRoute(upload(form(big)))).status).toBe(413);
    expect((await uploadRoute(upload(form(pngHeader(10_000, 10_000))))).status).toBe(413);
    expect(uploads).toEqual([]);
  });

  it("refuse un corps sans fichier", async () => {
    expect((await uploadRoute(upload(new FormData()))).status).toBe(400);
  });
});

describe("POST /api/admin/news avec images", () => {
  beforeEach(() => {
    admin = { id: "admin-1", isAdmin: true };
    resetRateLimits();
  });

  const post = (body: unknown) =>
    createRoute(
      new NextRequest("http://localhost:3000/api/admin/news", {
        method: "POST",
        headers: { origin: "http://localhost:3000", host: "localhost:3000", "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );

  it("publie un article dont les images sont dans notre bucket", async () => {
    expect((await post(valid)).status).toBe(201);
  });

  it("refuse une image du bucket d'un autre projet Supabase", async () => {
    const other = { ...image, src: "https://autre.supabase.co/storage/v1/object/public/news-images/a.jpg" };
    const res = await post({ ...valid, cover: other });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "invalid_article", message: expect.stringContaining("téléversées") });
  });
});
