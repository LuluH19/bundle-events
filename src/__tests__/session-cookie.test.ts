import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {} }) }));

import { rememberFromCookie, sessionCookieWrite } from "@/src/lib/supabase/session";

describe("session cookie lifetime", () => {
  it("keeps the device signed in for 30 days when asked", () => {
    const opts = sessionCookieWrite({ maxAge: 400 * 24 * 3600, path: "/" }, true);
    expect(opts.maxAge).toBe(30 * 24 * 3600);
    expect(opts.httpOnly).toBe(true);
    expect(opts.sameSite).toBe("lax");
  });

  it("ends with the browser session otherwise", () => {
    const opts = sessionCookieWrite({ maxAge: 400 * 24 * 3600, expires: new Date() }, false);
    expect(opts.maxAge).toBeUndefined();
    expect(opts.expires).toBeUndefined();
  });

  it("never turns a deletion into a live cookie", () => {
    expect(sessionCookieWrite({ maxAge: 0 }, true).maxAge).toBe(0);
    expect(sessionCookieWrite({ maxAge: 0 }, false).maxAge).toBe(0);
  });

  it("remembers by default, forgets only on an explicit choice", () => {
    expect(rememberFromCookie(undefined)).toBe(true);
    expect(rememberFromCookie("1")).toBe(true);
    expect(rememberFromCookie("0")).toBe(false);
  });
});
