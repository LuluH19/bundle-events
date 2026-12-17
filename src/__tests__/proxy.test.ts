import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

import { proxy } from "@/src/proxy";

describe("proxy trailing slash redirect", () => {
  it("redirige en 308 les URL avec slash final en gardant les paramètres de requête", async () => {
    const req = new NextRequest("https://bundleevent.me/evenements/?ville=Paris");
    const res = await proxy(req);
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toBe("https://bundleevent.me/evenements?ville=Paris");
  });

  it("redirige en 308 les sous-pages avec slash final", async () => {
    const req = new NextRequest("https://bundleevent.me/actualites/mon-article/");
    const res = await proxy(req);
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toBe("https://bundleevent.me/actualites/mon-article");
  });

  it("ne redirige pas la racine ni les chemins sans slash final", async () => {
    const rootRes = await proxy(new NextRequest("https://bundleevent.me/"));
    expect(rootRes.status).toBe(200);
    expect(rootRes.headers.get("location")).toBeNull();

    const pageRes = await proxy(new NextRequest("https://bundleevent.me/evenements"));
    expect(pageRes.status).toBe(200);
    expect(pageRes.headers.get("location")).toBeNull();
  });

  it("laisse passer /ingest/ sans redirection pour le proxy PostHog", async () => {
    const req = new NextRequest("https://bundleevent.me/ingest/e/?ip=1", {
      headers: { cookie: "be-session=secret", referer: "https://bundleevent.me/connexion" },
    });
    const res = await proxy(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("ne permet pas de redirection vers un hôte externe via un double slash initial", async () => {
    const req = new NextRequest("https://bundleevent.me//evil.com/");
    const res = await proxy(req);
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toBe("https://bundleevent.me/evil.com");
  });
});
