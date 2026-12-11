import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

type Admin = { id: string; isAdmin: boolean } | null;
let admin: Admin = null;
const calls: string[] = [];
let createResult: { ok: true } | { ok: false; error: "exists" | "not_found" | "failed" } = { ok: true };

vi.mock("@/src/lib/supabase/session", () => ({
  authAvailable: () => true,
  getCurrentAdmin: async () => (admin?.isAdmin ? admin : null),
  isAdminUser: (u: { app_metadata?: { role?: unknown } }) => u.app_metadata?.role === "admin",
}));

vi.mock("@/src/services/news-admin", () => ({
  isFileSlug: (slug: string) => slug === "article-fichier",
  createNews: async (a: { slug: string }) => {
    calls.push(`create:${a.slug}`);
    return createResult;
  },
  updateNews: async (a: { slug: string }) => {
    calls.push(`update:${a.slug}`);
    return { ok: true };
  },
  deleteNews: async (slug: string) => {
    calls.push(`delete:${slug}`);
    return { ok: true };
  },
  revalidateNews: (slug: string) => calls.push(`revalidate:${slug}`),
}));

import { resetRateLimits } from "@/src/lib/rate-limit";
import { POST } from "@/src/app/api/admin/news/route";
import { DELETE, PUT } from "@/src/app/api/admin/news/[slug]/route";

const article = {
  slug: "un-article",
  title: "Un titre court",
  description: "x".repeat(130),
  publishedAt: "2026-12-11",
  author: "Équipe Bundle Events",
  tags: ["concert"],
  lead: "Un chapeau.",
  blocks: [
    { type: "h2", text: "Intertitre" },
    { type: "p", text: "Texte." },
  ],
  sources: [
    { title: "A", publisher: "P", url: "https://a.fr" },
    { title: "B", publisher: "Q", url: "https://b.fr" },
  ],
};

const req = (method: string, body?: unknown, origin = "http://localhost:3000") =>
  new NextRequest("http://localhost:3000/api/admin/news", {
    method,
    headers: { origin, host: "localhost:3000", "content-type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
const ctx = (slug: string) => ({ params: Promise.resolve({ slug }) });

beforeEach(() => {
  admin = { id: "admin-1", isAdmin: true };
  createResult = { ok: true };
  calls.length = 0;
  resetRateLimits();
});

describe("isAdminUser", () => {
  it("ne lit que app_metadata.role", async () => {
    const { isAdminUser } = await vi.importActual<typeof import("@/src/lib/supabase/session")>("@/src/lib/supabase/session");
    expect(isAdminUser({ app_metadata: { role: "admin" } })).toBe(true);
    expect(isAdminUser({ app_metadata: {} })).toBe(false);
    expect(isAdminUser({ app_metadata: { role: "Admin" } })).toBe(false);
    // user_metadata is writable by the user: it must never grant rights.
    expect(isAdminUser({ app_metadata: {}, user_metadata: { role: "admin" } } as never)).toBe(false);
  });
});

describe("POST /api/admin/news", () => {
  it("publie un article valide puis revalide les pages", async () => {
    const res = await POST(req("POST", article));
    expect(res.status).toBe(201);
    expect(calls).toEqual(["create:un-article", "revalidate:un-article"]);
  });

  it("refuse un compte qui n'est pas admin, ou déconnecté", async () => {
    admin = { id: "user-1", isAdmin: false };
    expect((await POST(req("POST", article))).status).toBe(403);
    admin = null;
    expect((await POST(req("POST", article))).status).toBe(403);
    expect(calls).toEqual([]);
  });

  it("refuse une autre origine", async () => {
    expect((await POST(req("POST", article, "https://evil.example"))).status).toBe(403);
    expect(calls).toEqual([]);
  });

  it("renvoie l'erreur de validation à l'admin", async () => {
    const res = await POST(req("POST", { ...article, sources: [article.sources[0]] }));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "invalid_article", message: expect.stringContaining("deux sources") });
    expect(calls).toEqual([]);
  });

  it("signale un slug déjà pris", async () => {
    createResult = { ok: false, error: "exists" };
    expect((await POST(req("POST", article))).status).toBe(409);
    expect(calls).toEqual(["create:un-article"]);
  });

  it("limite le nombre d'écritures par admin", async () => {
    for (let i = 0; i < 30; i++) await POST(req("POST", article));
    expect((await POST(req("POST", article))).status).toBe(429);
  });
});

describe("PUT et DELETE /api/admin/news/[slug]", () => {
  it("modifie un article de la base", async () => {
    expect((await PUT(req("PUT", article), ctx("un-article"))).status).toBe(200);
    expect(calls).toEqual(["update:un-article", "revalidate:un-article"]);
  });

  it("refuse de changer le slug", async () => {
    expect((await PUT(req("PUT", article), ctx("autre-slug"))).status).toBe(400);
    expect(calls).toEqual([]);
  });

  it("laisse les articles en fichier en lecture seule", async () => {
    expect((await PUT(req("PUT", { ...article, slug: "article-fichier" }), ctx("article-fichier"))).status).toBe(409);
    expect((await DELETE(req("DELETE"), ctx("article-fichier"))).status).toBe(409);
    expect(calls).toEqual([]);
  });

  it("supprime un article de la base, admin seulement", async () => {
    admin = { id: "user-1", isAdmin: false };
    expect((await DELETE(req("DELETE"), ctx("un-article"))).status).toBe(403);
    admin = { id: "admin-1", isAdmin: true };
    expect((await DELETE(req("DELETE"), ctx("un-article"))).status).toBe(200);
    expect(calls).toEqual(["delete:un-article", "revalidate:un-article"]);
  });
});
