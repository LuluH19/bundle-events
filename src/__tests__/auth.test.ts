import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mergeBundleSummaries } from "@/src/utils/account";
import { isLoginToken, loginLink, normalizeEmail, normalizePseudo, resetLink, sameOrigin, signupLink } from "@/src/utils/auth";
import { authEmailHtml, authEmailSubject, authEmailText, type AuthEmailKind } from "@/src/utils/auth-email";
import type { BundleSummary } from "@/src/types";

const TOKEN = "a".repeat(56);

describe("normalizeEmail", () => {
  it("trims and lowercases a valid address", () => {
    expect(normalizeEmail("  Lea.Martin@Example.COM ")).toBe("lea.martin@example.com");
  });

  it("rejects non-strings, malformed and filter-breaking addresses", () => {
    for (const bad of [undefined, 42, "", "no-at.com", "a@b", 'x"y@a.fr', "a,b@a.fr", "a@b.fr)", `${"a".repeat(250)}@a.fr`]) {
      expect(normalizeEmail(bad)).toBeNull();
    }
  });
});

describe("login token and link", () => {
  it("accepts only hex hashes", () => {
    expect(isLoginToken(TOKEN)).toBe(true);
    expect(isLoginToken("abc")).toBe(false);
    expect(isLoginToken(`${TOKEN}&type=x`)).toBe(false);
    expect(isLoginToken(null)).toBe(false);
  });

  it("points to our own pages", () => {
    expect(signupLink("https://bundleevent.me/", TOKEN, "a@b.fr")).toBe(`https://bundleevent.me/inscription/finaliser?jeton=${TOKEN}&email=a%40b.fr`);
    expect(resetLink("https://bundleevent.me", TOKEN)).toBe(`https://bundleevent.me/connexion/nouveau-mot-de-passe?jeton=${TOKEN}`);
    expect(loginLink("https://bundleevent.me")).toBe("https://bundleevent.me/connexion");
  });

  it("checks the origin of form posts", () => {
    expect(sameOrigin("https://bundleevent.me", "bundleevent.me")).toBe(true);
    expect(sameOrigin("https://evil.example", "bundleevent.me")).toBe(false);
    expect(sameOrigin(null, "bundleevent.me")).toBe(false);
    expect(sameOrigin("not a url", "bundleevent.me")).toBe(false);
  });

  it("keeps tokens on our site while forms still send their origin", () => {
    for (const path of [["inscription", "finaliser"], ["connexion", "nouveau-mot-de-passe"]]) {
      const page = readFileSync(join(process.cwd(), "src", "app", ...path, "page.tsx"), "utf8");
      expect(page).not.toContain('"no-referrer"');
      expect(page).toContain('referrer: "same-origin"');
    }
  });
});

describe("normalizePseudo", () => {
  it("keeps a tidy pseudo", () => {
    expect(normalizePseudo("  Léa   M. ")).toBe("Léa M.");
    expect(normalizePseudo("roland_h-29")).toBe("roland_h-29");
  });

  it("rejects too short, too long or odd pseudos", () => {
    for (const bad of [undefined, 3, "ab", "a".repeat(25), "<script>", "-dash", "emoji🎸"]) expect(normalizePseudo(bad)).toBeNull();
  });
});

describe("auth emails", () => {
  const kinds: AuthEmailKind[] = ["signup", "exists", "reset"];
  const link = signupLink("https://bundleevent.me", TOKEN, "a@b.fr");

  it("are branded, link to our domain and never mention the backend", () => {
    for (const kind of kinds) {
      const html = authEmailHtml(kind, "https://bundleevent.me", link);
      const text = authEmailText(kind, link);
      expect(html).toContain("Bundle Events");
      expect(html).toContain(`href="${link.replace(/&/g, "&amp;")}"`);
      expect(text).toContain(link);
      expect(`${html}${text}${authEmailSubject(kind)}`.toLowerCase()).not.toContain("supabase");
    }
  });

  it("only mention an expiry for one-time links", () => {
    expect(authEmailText("signup", link)).toContain("ne sert qu'une fois");
    expect(authEmailText("exists", link)).not.toContain("ne sert qu'une fois");
  });

  it("load the logo from the public site, even when sent from a local server", () => {
    const html = authEmailHtml("signup", "http://localhost:3000", link);
    expect(html).toContain('src="https://bundleevent.me/favicon/web-app-manifest-192x192.png"');
    expect(html).not.toContain("localhost:3000/favicon");
  });

  it("escape the link", () => {
    expect(authEmailHtml("reset", "https://bundleevent.me", 'https://x.fr/"><script>')).not.toContain("<script>");
  });
});

describe("mergeBundleSummaries", () => {
  const b = (uuid: string, updated: string): BundleSummary =>
    ({ uuid, data: {} as BundleSummary["data"], created_at: "2026-01-01T00:00:00Z", updated_at: updated }) as BundleSummary;

  it("dedupes, sorts by last update and limits", () => {
    const merged = mergeBundleSummaries(
      [
        [b("a", "2026-03-01T00:00:00Z"), b("b", "2026-01-01T00:00:00Z")],
        [b("a", "2026-03-01T00:00:00Z"), b("c", "2026-02-01T00:00:00Z")],
      ],
      2,
    );
    expect(merged.map((x) => x.uuid)).toEqual(["a", "c"]);
  });
});

describe("the browser never talks to the database", () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        if (name !== "__tests__") walk(path);
      } else if (/\.tsx?$/.test(name)) files.push(path);
    }
  };
  walk(join(process.cwd(), "src"));

  it("no client file imports the database client or its config", () => {
    const offenders = files.filter((f) => {
      const src = readFileSync(f, "utf8");
      const isClient = /^\s*["']use client["']/.test(src) || /instrumentation-client\.ts$/.test(f);
      return isClient && /@supabase\/|config\/supabase|lib\/supabase/.test(src);
    });
    expect(offenders).toEqual([]);
  });

  it("no code reads a public database variable outside the server-only config", () => {
    const offenders = files.filter((f) => !f.endsWith(join("config", "supabase.ts")) && readFileSync(f, "utf8").includes("NEXT_PUBLIC_SUPABASE"));
    expect(offenders).toEqual([]);
  });
});

describe("redactLoginToken", () => {
  it("hides the login token in analytics URLs", async () => {
    const { redactLoginToken } = await import("@/src/utils/redact");
    expect(redactLoginToken(`https://bundleevent.me/connexion/confirmer?jeton=${TOKEN}`)).toBe("https://bundleevent.me/connexion/confirmer?jeton=masque");
    expect(redactLoginToken(`/connexion/confirmer?a=1&jeton=${TOKEN}#x`)).toBe("/connexion/confirmer?a=1&jeton=masque#x");
    expect(redactLoginToken("https://bundleevent.me/cookies")).toBe("https://bundleevent.me/cookies");
    expect(redactLoginToken(`/inscription/finaliser?jeton=${TOKEN}&email=a%40b.fr`)).toBe("/inscription/finaliser?jeton=masque&email=masque");
    expect(redactLoginToken(null)).toBeNull();
  });
});
