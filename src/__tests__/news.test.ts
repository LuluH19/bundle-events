import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath: () => {}, revalidateTag: () => {} }));

import { getFileNews, mergeNews, NEWS_DIR, loadNewsFrom, parseDbNewsRows } from "@/src/services/news";
import {
  buildNewsArticleJsonLd,
  NEWS_DESCRIPTION_MAX,
  NEWS_DESCRIPTION_MIN,
  NEWS_TITLE_MAX,
  parseNewsArticle,
  readingMinutes,
  slugifyNewsTitle,
  sortNews,
} from "@/src/utils/news";
import { articleFromDraft, draftFromArticle, newDraft } from "@/src/utils/news-draft";
import { parseVenueLink, venueLink } from "@/src/utils/venue-link";
import type { NewsArticle, Venue } from "@/src/types";

const valid = {
  slug: "un-article",
  title: "Un titre court",
  description: "x".repeat(130),
  publishedAt: "2026-11-28",
  author: "Équipe Bundle Events",
  tags: ["concert"],
  lead: "Un chapeau.",
  blocks: [
    { type: "h2", text: "Intertitre" },
    { type: "p", text: "Texte." },
    { type: "ul", items: ["Un", "Deux"] },
  ],
  sources: [
    { title: "A", publisher: "P", url: "https://a.fr" },
    { title: "B", publisher: "Q", url: "https://b.fr" },
  ],
};

describe("parseNewsArticle", () => {
  it("accepte un article complet", () => {
    expect(parseNewsArticle(valid).slug).toBe("un-article");
  });

  it.each([
    ["slug avec majuscules", { slug: "Un-Article" }],
    ["titre trop long", { title: "t".repeat(NEWS_TITLE_MAX + 1) }],
    ["description trop courte", { description: "x".repeat(NEWS_DESCRIPTION_MIN - 1) }],
    ["description trop longue", { description: "x".repeat(NEWS_DESCRIPTION_MAX + 1) }],
    ["date mal formée", { publishedAt: "28/11/2026" }],
    ["une seule source", { sources: [valid.sources[0]] }],
    ["source en http", { sources: [valid.sources[0], { title: "B", publisher: "Q", url: "http://b.fr" }] }],
    ["slug trop long", { slug: "a".repeat(81) }],
    ["sans intertitre", { blocks: [{ type: "p", text: "Texte." }] }],
    ["bloc inconnu", { blocks: [{ type: "h2", text: "T" }, { type: "html", text: "<b>x</b>" }] }],
  ])("rejette : %s", (_label, patch) => {
    expect(() => parseNewsArticle({ ...valid, ...patch })).toThrow();
  });
});

describe("articles publiés", () => {
  it("chaque fichier de src/content/news est valide et porte le nom de son slug", () => {
    const articles = loadNewsFrom(NEWS_DIR);
    expect(articles.length).toBeGreaterThan(0);
    expect(new Set(articles.map((a) => a.slug)).size).toBe(articles.length);
  });

  it("sont triés du plus récent au plus ancien", () => {
    const dates = getFileNews().map((a) => a.publishedAt);
    expect(dates).toEqual([...dates].sort().reverse());
  });
});

describe("articles publiés depuis l'admin", () => {
  const article = parseNewsArticle(valid);

  it("ignore une ligne invalide ou dont le slug diffère", () => {
    const rows = [
      { slug: "un-article", data: valid, created_at: "", updated_at: "" },
      { slug: "casse", data: { ...valid, slug: "casse", title: "" }, created_at: "", updated_at: "" },
      { slug: "autre", data: valid, created_at: "", updated_at: "" },
    ];
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(parseDbNewsRows(rows).map((a) => a.slug)).toEqual(["un-article"]);
    spy.mockRestore();
  });

  it("garde l'article en fichier quand un slug existe des deux côtés, puis trie", () => {
    const file = { ...article, slug: "commun", title: "Fichier", publishedAt: "2026-01-01" };
    const db = [
      { ...article, slug: "commun", title: "Base" },
      { ...article, slug: "neuf", publishedAt: "2026-12-10" },
    ];
    const merged = mergeNews([file], db);
    expect(merged.map((a) => a.slug)).toEqual(["neuf", "commun"]);
    expect(merged[1].title).toBe("Fichier");
  });
});

describe("formulaire d'article", () => {
  it("fait un slug lisible à partir du titre", () => {
    expect(slugifyNewsTitle("Trains de Noël 2026 : vacances, billets & grèves !")).toBe("trains-de-noel-2026-vacances-billets-greves");
    expect(slugifyNewsTitle("Œuvre  d'été")).toBe("oeuvre-d-ete");
    expect(slugifyNewsTitle("a ".repeat(60)).length).toBeLessThanOrEqual(80);
    expect(slugifyNewsTitle("a ".repeat(60)).endsWith("-")).toBe(false);
  });

  it("fait l'aller-retour article → formulaire → article", () => {
    const article = parseNewsArticle({ ...valid, updatedAt: "2026-12-01" });
    expect(parseNewsArticle(articleFromDraft(draftFromArticle(article)))).toEqual(article);
  });

  it("nettoie les listes, les mots-clés et les sources vides", () => {
    const draft = newDraft("2026-12-11");
    const raw = articleFromDraft({
      ...draft,
      tags: " SNCF, , grèves ",
      blocks: [{ key: "k", type: "ul", text: "Un\n\n  Deux  \n", image: null }],
      sources: [...draft.sources, { key: "s", title: "A", publisher: "P", url: "https://a.fr" }],
    });
    expect(raw.tags).toEqual(["SNCF", "grèves"]);
    expect(raw.blocks).toEqual([{ type: "ul", items: ["Un", "Deux"] }]);
    expect(raw.sources).toEqual([{ title: "A", publisher: "P", url: "https://a.fr" }]);
    expect(raw).not.toHaveProperty("updatedAt");
    expect(raw.publishedAt).toBe("2026-12-11");
  });
});

describe("outils d'article", () => {
  const article = parseNewsArticle(valid) as NewsArticle;

  it("trie par date puis par slug", () => {
    const older = { ...article, slug: "b", publishedAt: "2026-01-01" };
    const newer = { ...article, slug: "a", publishedAt: "2026-12-01" };
    expect(sortNews([older, newer]).map((a) => a.slug)).toEqual(["a", "b"]);
  });

  it("donne au moins une minute de lecture", () => {
    expect(readingMinutes(article)).toBe(1);
  });

  it("décrit l'article en NewsArticle avec fil d'Ariane", () => {
    const graph = buildNewsArticleJsonLd(article, "https://bundleevent.me")["@graph"];
    expect(graph[0]).toMatchObject({
      "@type": "NewsArticle",
      headline: "Un titre court",
      datePublished: "2026-11-28",
      dateModified: "2026-11-28",
      mainEntityOfPage: "https://bundleevent.me/actualites/un-article",
    });
    expect(graph[1]["@type"]).toBe("BreadcrumbList");
  });
});

describe("lien événement → voyage", () => {
  const venue: Venue = {
    id: "oa-42",
    name: "Concert à l'Accor Arena",
    address: "8 Boulevard de Bercy, 75012 Paris",
    coords: { lat: 48.838611, lng: 2.378611 },
    city: "Paris",
    dateLabel: "12 décembre 2026",
    startDate: "2026-12-12",
    startTime: "20:00",
    endDate: "2026-12-13",
  };

  it("fait l'aller-retour sans perte", () => {
    const link = venueLink(venue);
    expect(link.startsWith("/?")).toBe(true);
    expect(parseVenueLink(link.slice(1))).toEqual(venue);
  });

  it("ignore un lien incomplet ou aux coordonnées impossibles", () => {
    expect(parseVenueLink("")).toBeNull();
    expect(parseVenueLink("evenement=Zenith&lat=abc&lng=2")).toBeNull();
    expect(parseVenueLink("evenement=Zenith&lat=95&lng=2")).toBeNull();
    expect(parseVenueLink("lat=48&lng=2")).toBeNull();
  });

  it("garde les dates de l'événement pour préremplir le calendrier", () => {
    const v = parseVenueLink(venueLink(venue).slice(1));
    expect(v?.startDate).toBe("2026-12-12");
    expect(v?.endDate).toBe("2026-12-13");
    expect(v?.startTime).toBe("20:00");
  });

  it("ignore une date mal formée", () => {
    const v = parseVenueLink("evenement=Zenith&lat=48&lng=2&debut=12/12/2026&fin=2026-12-13");
    expect(v?.startDate).toBeUndefined();
    expect(v?.endDate).toBeUndefined();
    expect(parseVenueLink("evenement=Zenith&lat=48&lng=2&debut=2026-12-12&fin=demain")?.endDate).toBeUndefined();
    expect(parseVenueLink("evenement=Zenith&lat=48&lng=2&debut=2026-12-12&heure=20h")?.startTime).toBeUndefined();
    expect(parseVenueLink("evenement=Zenith&lat=48&lng=2&heure=20:00")?.startTime).toBeUndefined();
  });

  it("tronque les textes trop longs", () => {
    const v = parseVenueLink(`evenement=${"a".repeat(500)}&lat=48&lng=2`);
    expect(v?.name.length).toBe(200);
    expect(v?.id).toBe("link-48.00000,2.00000");
  });
});
