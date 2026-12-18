import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath: () => {}, revalidateTag: () => {} }));

import { getAllNews, getAllNewsWithScheduled, getFileNews } from "@/src/services/news";
import { filterPublishedNews, isNewsPublished, newsToday } from "@/src/utils/news";

describe("newsToday", () => {
  it("donne la date de Paris, pas celle d'UTC", () => {
    // 23 h 30 UTC le 18 décembre = 0 h 30 à Paris (heure d'hiver), donc déjà le 19.
    expect(newsToday(new Date("2026-12-18T23:30:00Z"))).toBe("2026-12-19");
    // 21 h 59 UTC le 1er juillet = 23 h 59 à Paris (heure d'été), encore le 1er.
    expect(newsToday(new Date("2026-07-01T21:59:00Z"))).toBe("2026-07-01");
    expect(newsToday(new Date("2026-07-01T22:00:00Z"))).toBe("2026-07-02");
  });
});

describe("isNewsPublished", () => {
  it("publie le jour même et après, cache avant", () => {
    expect(isNewsPublished({ publishedAt: "2026-12-18" }, "2026-12-18")).toBe(true);
    expect(isNewsPublished({ publishedAt: "2026-12-17" }, "2026-12-18")).toBe(true);
    expect(isNewsPublished({ publishedAt: "2026-12-19" }, "2026-12-18")).toBe(false);
  });

  it("filtre une liste sans changer l'ordre", () => {
    const list = [{ publishedAt: "2026-12-20" }, { publishedAt: "2026-12-18" }, { publishedAt: "2026-12-10" }];
    expect(filterPublishedNews(list, "2026-12-18")).toEqual([{ publishedAt: "2026-12-18" }, { publishedAt: "2026-12-10" }]);
    expect(filterPublishedNews(list, "2026-12-09")).toEqual([]);
  });
});

describe("getAllNews", () => {
  it("cache les articles dont la date n'est pas arrivée", async () => {
    expect(await getAllNews(new Date("2020-01-01T12:00:00Z"))).toEqual([]);
  });

  it("montre tout dès que les dates sont passées", async () => {
    const all = await getAllNews(new Date("2099-01-01T12:00:00Z"));
    expect(all.map((a) => a.slug)).toEqual(getFileNews().map((a) => a.slug));
  });

  it("garde les articles programmés pour l'admin et le contrôle des slugs", async () => {
    const withScheduled = await getAllNewsWithScheduled();
    expect(withScheduled.length).toBe(getFileNews().length);
    expect((await getAllNews(new Date("2020-01-01T12:00:00Z"))).length).toBeLessThan(withScheduled.length);
  });
});
