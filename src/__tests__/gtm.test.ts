import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function stubBrowser(href: string, cookie = "", referrer = "") {
  const appended: Array<{ src: string; async: boolean }> = [];
  const written: string[] = [];
  const win: { dataLayer?: unknown[]; location: URL } = { location: new URL(href) };
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", {
    referrer,
    get cookie() {
      return cookie;
    },
    set cookie(value: string) {
      written.push(value);
    },
    createElement: () => ({ src: "", async: false }),
    head: { appendChild: (el: { src: string; async: boolean }) => appended.push(el) },
  });
  return { win, appended, written };
}

describe("Google Tag Manager consent loader", () => {
  const originalId = process.env.GTM_ID;

  beforeEach(() => {
    vi.resetModules();
    process.env.GTM_ID = "GTM-T3F7P5RF";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalId === undefined) delete process.env.GTM_ID;
    else process.env.GTM_ID = originalId;
  });

  it("sets consent defaults, starts the container and injects gtm.js once", async () => {
    const { win, appended } = stubBrowser("https://bundleevent.me/");
    const { startGtm } = await import("@/src/lib/gtm");
    startGtm();
    startGtm();

    expect(appended).toHaveLength(1);
    expect(appended[0]).toEqual({ src: "https://www.googletagmanager.com/gtm.js?id=GTM-T3F7P5RF", async: true });
    const [defaults, start, update] = win.dataLayer!;
    expect(Array.from(defaults as ArrayLike<unknown>)).toEqual([
      "consent",
      "default",
      { analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" },
    ]);
    expect(start).toMatchObject({ event: "gtm.js" });
    expect(Array.from(update as ArrayLike<unknown>)).toEqual(["consent", "update", { analytics_storage: "granted" }]);
  });

  it("does nothing without a valid container id", async () => {
    process.env.GTM_ID = "G-ABC\"><script>";
    const { win, appended } = stubBrowser("https://bundleevent.me/");
    const { startGtm } = await import("@/src/lib/gtm");
    startGtm();
    expect(appended).toHaveLength(0);
    expect(win.dataLayer).toBeUndefined();
  });

  it("never loads on a page whose URL or referrer carries a login token", async () => {
    for (const [href, referrer] of [
      ["https://bundleevent.me/inscription?jeton=abc", ""],
      ["https://bundleevent.me/compte", "https://bundleevent.me/connexion?email=a%40b.fr"],
    ]) {
      vi.resetModules();
      const { appended } = stubBrowser(href, "", referrer);
      const { startGtm } = await import("@/src/lib/gtm");
      startGtm();
      expect(appended).toHaveLength(0);
    }
  });

  it("revokes storage and deletes GA cookies on the parent domain", async () => {
    const { win, written } = stubBrowser("https://www.bundleevent.me/", "_ga=1; be-consent=v2.denied.5; _ga_ABC=2");
    const { startGtm, stopGtm } = await import("@/src/lib/gtm");
    startGtm();
    stopGtm();

    expect(Array.from(win.dataLayer!.at(-1) as ArrayLike<unknown>)).toEqual(["consent", "update", { analytics_storage: "denied" }]);
    expect(written).toContain("_ga=; Max-Age=0; Path=/; Domain=.bundleevent.me");
    expect(written).toContain("_ga_ABC=; Max-Age=0; Path=/; Domain=.www.bundleevent.me");
    expect(written.some((c) => c.startsWith("be-consent"))).toBe(false);
  });
});
