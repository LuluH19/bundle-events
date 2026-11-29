import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {} }) }));

import { ResponseCookies } from "next/dist/compiled/@edge-runtime/cookies";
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

  it("never renames the cookie it writes", () => {
    expect("name" in sessionCookieWrite({ name: "be-session" } as never, true)).toBe(false);
    const jar = new ResponseCookies(new Headers());
    jar.set("be-remember", "1", sessionCookieWrite({}, true));
    jar.set("be-session.0", "part-a", sessionCookieWrite({ maxAge: 400 * 24 * 3600 }, true));
    jar.set("be-session.1", "part-b", sessionCookieWrite({ maxAge: 400 * 24 * 3600 }, true));
    const written = jar.getAll().map((c) => `${c.name}=${c.value}`);
    expect(written).toEqual(["be-remember=1", "be-session.0=part-a", "be-session.1=part-b"]);
  });

  it("remembers by default, forgets only on an explicit choice", () => {
    expect(rememberFromCookie(undefined)).toBe(true);
    expect(rememberFromCookie("1")).toBe(true);
    expect(rememberFromCookie("0")).toBe(false);
  });
});
