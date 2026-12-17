import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

const jar = new Map<string, string>();
const signInWithIdToken = vi.fn();
const sessionCalls: (boolean | undefined)[] = [];

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string, options?: { maxAge?: number }) => {
      if (options?.maxAge === 0) jar.delete(name);
      else jar.set(name, value);
    },
  }),
}));
vi.mock("@/src/lib/supabase/session", () => ({
  authAvailable: () => true,
  baseCookieOptions: { path: "/", sameSite: "lax", httpOnly: true, secure: false },
  getSupabaseSession: async (remember?: boolean) => {
    sessionCalls.push(remember);
    return { auth: { signInWithIdToken } };
  },
}));
vi.mock("@/src/config/google-auth", () => ({
  googleAuthConfig: {
    clientId: "client-id",
    clientSecret: "client-secret",
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    timeoutMs: 8000,
    flowCookie: "be-google",
    flowMaxAgeSeconds: 600,
  },
}));

import { authConfig } from "@/src/config/auth";
import { resetRateLimits } from "@/src/lib/rate-limit";
import { POST as start } from "@/src/app/api/auth/google/route";
import { GET as callback } from "@/src/app/api/auth/google/callback/route";
import { safeReturnPath, suggestPseudo } from "@/src/utils/auth";

const ORIGIN = "http://localhost:3000";
const fetchMock = vi.fn();

function startReq(fields: Record<string, string>, origin = ORIGIN) {
  return new NextRequest(`${ORIGIN}/api/auth/google`, {
    method: "POST",
    headers: { origin, host: "localhost:3000", "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  });
}

async function begin(fields: Record<string, string> = {}) {
  const res = await start(startReq(fields));
  return { res, url: new URL(res.headers.get("location")!) };
}

const back = (query: Record<string, string>) =>
  callback(new NextRequest(`${ORIGIN}/api/auth/google/callback?${new URLSearchParams(query)}`, { headers: { host: "localhost:3000" } }));

const user = (metadata: Record<string, unknown>) => ({ data: { user: { id: "u1", email: "lea@exemple.fr", user_metadata: metadata } }, error: null });

beforeEach(() => {
  jar.clear();
  sessionCalls.length = 0;
  resetRateLimits();
  signInWithIdToken.mockReset().mockResolvedValue(user({ pseudo: "Léa69" }));
  fetchMock.mockReset().mockResolvedValue(Response.json({ id_token: "id-token", access_token: "access-token" }));
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("safeReturnPath", () => {
  it("keeps a path of our site", () => {
    expect(safeReturnPath("/5259870f/reserver?x=1#hotel")).toBe("/5259870f/reserver?x=1#hotel");
  });

  it("falls back to the trips list for other sites, loops and junk", () => {
    const bad = [undefined, 4, "", "/", "https://evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example", "/.//evil.example", "/a/..//evil.example", "javascript:alert(1)", "/api/auth/logout", "/connexion?mode=oubli", "/inscription/pseudo", `/${"a".repeat(600)}`];
    for (const value of bad) expect(safeReturnPath(value)).toBe("/#mes-voyages");
  });
});

describe("suggestPseudo", () => {
  it("proposes the first name only", () => {
    expect(suggestPseudo({ full_name: "Léa Martin" })).toBe("Léa");
    expect(suggestPseudo({ name: "Jean-Marc Petit" })).toBe("Jean-Marc");
  });

  it("proposes nothing when the name cannot be a pseudo", () => {
    for (const meta of [undefined, {}, { full_name: "Al B" }, { full_name: 12 }, { name: "<b>x</b>" }]) expect(suggestPseudo(meta)).toBe("");
  });
});

describe("POST /api/auth/google", () => {
  it("sends the visitor to Google with state, nonce and PKCE", async () => {
    const { res, url } = await begin({ remember: "1" });
    expect(res.status).toBe(303);
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    const p = url.searchParams;
    const flow = JSON.parse(jar.get("be-google")!);
    expect(p.get("client_id")).toBe("client-id");
    expect(p.get("redirect_uri")).toBe(`${ORIGIN}/api/auth/google/callback`);
    expect(p.get("scope")).toBe("openid email profile");
    expect(p.get("state")).toBe(flow.state);
    expect(p.get("nonce")).toBe(createHash("sha256").update(flow.nonce).digest("hex"));
    expect(p.get("code_challenge_method")).toBe("S256");
    expect(p.get("code_challenge")).toBe(createHash("sha256").update(flow.verifier).digest("base64url"));
    expect(url.toString()).not.toContain("client-secret");
    expect(url.toString()).not.toContain(flow.verifier);
  });

  it("refuses a form posted from another site", async () => {
    expect((await start(startReq({}, "https://evil.example"))).status).toBe(403);
    expect(jar.size).toBe(0);
  });

  it("ignores an oversized form instead of failing", async () => {
    const { url } = await begin({ next: `/${"a".repeat(3000)}` });
    expect(url.hostname).toBe("accounts.google.com");
    expect(JSON.parse(jar.get("be-google")!).next).toBe("/#mes-voyages");
  });

  it("limits attempts per IP", async () => {
    for (let i = 0; i < authConfig.signInPerIp.max; i++) await begin();
    expect((await begin()).url.pathname).toBe("/connexion");
  });
});

describe("GET /api/auth/google/callback", () => {
  it("signs in and returns to the page the visitor left", async () => {
    const { url } = await begin({ remember: "0", next: "/abc/reserver" });
    const flow = JSON.parse(jar.get("be-google")!);
    const res = await back({ code: "the-code", state: url.searchParams.get("state")! });
    expect(res.headers.get("location")).toBe(`${ORIGIN}/abc/reserver`);
    const body = new URLSearchParams(fetchMock.mock.calls[0][1].body);
    expect(body.get("code")).toBe("the-code");
    expect(body.get("code_verifier")).toBe(flow.verifier);
    expect(signInWithIdToken).toHaveBeenCalledWith({ provider: "google", token: "id-token", access_token: "access-token", nonce: flow.nonce });
    expect(sessionCalls).toEqual([false]);
    expect(jar.has("be-google")).toBe(false);
  });

  it("asks a new account for its pseudo only", async () => {
    signInWithIdToken.mockResolvedValue(user({ full_name: "Léa Martin" }));
    const { url } = await begin({ next: "/abc/reserver" });
    const res = await back({ code: "c", state: url.searchParams.get("state")! });
    expect(res.headers.get("location")).toBe(`${ORIGIN}/inscription/pseudo?suite=%2Fabc%2Freserver`);
    expect(sessionCalls).toEqual([true]);
  });

  it("never signs in with a wrong, missing or replayed state", async () => {
    expect((await back({ code: "c", state: "x" })).headers.get("location")).toBe(`${ORIGIN}/connexion?erreur=google`);
    const { url } = await begin();
    const state = url.searchParams.get("state")!;
    expect((await back({ code: "c", state: "x" })).headers.get("location")).toBe(`${ORIGIN}/connexion?erreur=google`);
    expect((await back({ code: "c", state })).headers.get("location")).toBe(`${ORIGIN}/connexion?erreur=google`);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(signInWithIdToken).not.toHaveBeenCalled();
  });

  it("brings a visitor who cancels back to their trip", async () => {
    const { url } = await begin({ next: "/abc/reserver" });
    const res = await back({ error: "access_denied", state: url.searchParams.get("state")! });
    expect(res.headers.get("location")).toBe(`${ORIGIN}/abc/reserver`);
  });

  it("stops calling Google when one IP forges its own flow cookie", async () => {
    for (let i = 0; i < authConfig.signInPerIp.max + 3; i++) {
      jar.set("be-google", JSON.stringify({ state: "x", nonce: "x", verifier: "x" }));
      await back({ code: "junk", state: "x" });
    }
    expect(fetchMock).toHaveBeenCalledTimes(authConfig.signInPerIp.max);
  });

  it("goes back to the form without an error when the visitor cancels", async () => {
    const { url } = await begin();
    const res = await back({ error: "access_denied", state: url.searchParams.get("state")! });
    expect(res.headers.get("location")).toBe(`${ORIGIN}/connexion`);
  });

  it("shows one neutral error when Google or the auth server fails", async () => {
    const failures = [
      () => fetchMock.mockResolvedValueOnce(Response.json({ error: "invalid_grant" }, { status: 400 })),
      () => fetchMock.mockRejectedValueOnce(new Error("timeout")),
      () => fetchMock.mockResolvedValueOnce(Response.json({})),
      () => signInWithIdToken.mockResolvedValueOnce({ data: { user: null }, error: { message: "provider disabled" } }),
    ];
    for (const fail of failures) {
      fail();
      const { url } = await begin();
      const res = await back({ code: "c", state: url.searchParams.get("state")! });
      expect(res.headers.get("location")).toBe(`${ORIGIN}/connexion?erreur=google`);
    }
  });
});
