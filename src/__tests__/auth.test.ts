import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mergeBundleSummaries } from "@/src/utils/account";
import { confirmLink, isLoginToken, normalizeEmail, sameOrigin } from "@/src/utils/auth";
import { loginEmailHtml, loginEmailSubject, loginEmailText } from "@/src/utils/login-email";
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

  it("points to our own confirm page", () => {
    expect(confirmLink("https://bundleevent.me/", TOKEN)).toBe(`https://bundleevent.me/connexion/confirmer?jeton=${TOKEN}`);
  });

  it("checks the origin of form posts", () => {
    expect(sameOrigin("https://bundleevent.me", "bundleevent.me")).toBe(true);
    expect(sameOrigin("https://evil.example", "bundleevent.me")).toBe(false);
    expect(sameOrigin(null, "bundleevent.me")).toBe(false);
    expect(sameOrigin("not a url", "bundleevent.me")).toBe(false);
  });

  it("lets the confirm page send its origin with the form", () => {
    const page = readFileSync(join(process.cwd(), "src", "app", "connexion", "confirmer", "page.tsx"), "utf8");
    expect(page).not.toContain('"no-referrer"');
    expect(page).toContain('referrer: "same-origin"');
  });
});

describe("login email", () => {
  const link = confirmLink("https://bundleevent.me", TOKEN);

  it("is branded, links to our domain and never mentions the backend", () => {
    for (const isNew of [true, false]) {
      const html = loginEmailHtml("https://bundleevent.me", link, isNew);
      const text = loginEmailText(link, isNew);
      expect(html).toContain("Bundle Events");
      expect(html).toContain(`href="${link}"`);
      expect(text).toContain(link);
      expect(`${html}${text}${loginEmailSubject(isNew)}`.toLowerCase()).not.toContain("supabase");
    }
  });

  it("loads the logo from the public site, even when sent from a local server", () => {
    const html = loginEmailHtml("http://localhost:3000", link, true);
    expect(html).toContain('src="https://bundleevent.me/favicon/web-app-manifest-192x192.png"');
    expect(html).not.toContain("localhost:3000/favicon");
  });

  it("escapes the link", () => {
    expect(loginEmailHtml("https://bundleevent.me", 'https://x.fr/"><script>', false)).not.toContain("<script>");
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
    expect(redactLoginToken(null)).toBeNull();
  });
});
