import { describe, expect, it } from "vitest";
import { addDays, parseArgs, problems, scheduleDates } from "../../scripts/news-publish.mjs";

const valid = {
  slug: "un-article",
  title: "Un titre court",
  description: "x".repeat(130),
  publishedAt: "2026-12-19",
  blocks: [{ type: "h2", text: "Intertitre" }],
  sources: [
    { title: "A", publisher: "P", url: "https://a.fr" },
    { title: "B", publisher: "Q", url: "https://b.fr" },
  ],
};

describe("scheduleDates", () => {
  it("répartit les articles jour après jour", () => {
    expect(scheduleDates(5, "2026-12-19", 2)).toEqual(["2026-12-19", "2026-12-19", "2026-12-20", "2026-12-20", "2026-12-21"]);
    expect(scheduleDates(3, "2026-12-19", 1)).toEqual(["2026-12-19", "2026-12-20", "2026-12-21"]);
  });

  it("passe d'un mois ou d'une année à l'autre", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
  });
});

describe("problems", () => {
  it("accepte un article correct", () => {
    expect(problems(valid)).toEqual([]);
  });

  it("repère ce que le serveur refuserait", () => {
    expect(problems({ ...valid, slug: "Mauvais Slug" })).toContain("slug invalide");
    expect(problems({ ...valid, title: "x".repeat(71) })).toHaveLength(1);
    expect(problems({ ...valid, description: "court" })).toHaveLength(1);
    expect(problems({ ...valid, publishedAt: "19/12/2026" })).toHaveLength(1);
    expect(problems({ ...valid, blocks: [{ type: "p", text: "Texte" }] })).toContain("au moins un intertitre h2");
    expect(problems({ ...valid, sources: [valid.sources[0]] })).toContain("au moins deux sources en https");
    expect(problems({ ...valid, sources: [valid.sources[0], { title: "B", publisher: "Q", url: "http://b.fr" }] })).toContain("au moins deux sources en https");
  });
});

describe("parseArgs", () => {
  it("lit les options et les chemins", () => {
    expect(parseArgs(["a.json", "dossier", "--dry-run", "--start", "2026-12-20", "--per-day", "3", "--update"])).toMatchObject({
      paths: ["a.json", "dossier"],
      dryRun: true,
      update: true,
      start: "2026-12-20",
      perDay: 3,
      check: false,
    });
  });
});
