import { describe, expect, it } from "vitest";
import { resolveSiteUrl } from "@/src/config/site";
import {
  AI_CRAWLERS,
  buildEventsJsonLd,
  buildJsonLd,
  buildLlmsTxt,
  buildManifest,
  buildPageMetadata,
  buildRobots,
  buildSitemap,
  DEFAULT_OG_IMAGE,
  serializeJsonLd,
  stripTrailingSlash,
} from "@/src/utils/seo";
import type { Venue } from "@/src/types";

const BASE = "https://bundleevent.me";

describe("siteUrl", () => {
  it("normalise l'URL du site avec protocole et sans slash final", () => {
    expect(resolveSiteUrl("https://bundleevent.me/")).toBe(BASE);
    expect(resolveSiteUrl(" bundleevent.me/ ")).toBe(BASE);
    expect(resolveSiteUrl(undefined, "bundleevent.me")).toBe(BASE);
    expect(resolveSiteUrl(undefined, undefined)).toBe("http://localhost:3000");
  });
});

describe("pageMetadata", () => {
  it("conserve locale, siteName, image OG et carte Twitter propres à chaque page", () => {
    const meta = buildPageMetadata({
      title: "Événements",
      description: "Les concerts à venir.",
      path: "/evenements",
    });
    expect(meta.alternates).toEqual({ canonical: "/evenements" });
    expect(meta.openGraph).toMatchObject({
      type: "website",
      locale: "fr_FR",
      siteName: "Bundle Events",
      url: "/evenements",
      title: "Événements",
      description: "Les concerts à venir.",
      images: [DEFAULT_OG_IMAGE],
    });
    expect(meta.twitter).toMatchObject({
      card: "summary_large_image",
      title: "Événements",
      description: "Les concerts à venir.",
      images: [DEFAULT_OG_IMAGE],
    });
  });
});

describe("robots", () => {
  it("ouvre le site, ferme les routes internes et pointe vers le sitemap", () => {
    const robots = buildRobots(BASE);
    const rules = Array.isArray(robots.rules) ? robots.rules : [robots.rules];
    expect(rules[0]).toMatchObject({ userAgent: "*", allow: "/", disallow: ["/api/", "/ingest/", "/connexion", "/inscription/", "/compte", "/admin"] });
    expect(robots.sitemap).toBe(`${BASE}/sitemap.xml`);
  });

  it("autorise explicitement les robots des IA, llms.txt compris", () => {
    const rules = buildRobots(BASE).rules;
    const ai = (Array.isArray(rules) ? rules : [rules]).find((r) => Array.isArray(r.userAgent));
    expect(ai?.userAgent).toEqual(AI_CRAWLERS);
    expect(ai?.allow).toContain("/llms.txt");
    expect(AI_CRAWLERS).toEqual(expect.arrayContaining(["GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended"]));
  });
});

describe("sitemap", () => {
  const now = new Date("2026-11-28T00:00:00Z");

  it("liste les pages publiques, jamais un voyage partagé ni /cookies", () => {
    const urls = buildSitemap(BASE, now).map((e) => e.url);
    expect(urls).toEqual([BASE, `${BASE}/evenements`, `${BASE}/actualites`, `${BASE}/confidentialite`]);
  });

  it("ajoute chaque article avec sa date de mise à jour", () => {
    const entries = buildSitemap(BASE, now, [
      { slug: "a", publishedAt: "2026-11-01" },
      { slug: "b", publishedAt: "2026-11-10", updatedAt: "2026-11-20" },
    ]);
    expect(entries.find((e) => e.url === `${BASE}/actualites`)?.lastModified).toEqual(new Date("2026-11-20"));
    expect(entries.find((e) => e.url === `${BASE}/actualites/b`)?.lastModified).toEqual(new Date("2026-11-20"));
    expect(entries).toHaveLength(6);
  });
});

describe("stripTrailingSlash", () => {
  it("retire le slash final des pages publiques et ignore la racine et /ingest", () => {
    expect(stripTrailingSlash("/")).toBeNull();
    expect(stripTrailingSlash("/evenements")).toBeNull();
    expect(stripTrailingSlash("/evenements/")).toBe("/evenements");
    expect(stripTrailingSlash("/actualites/mon-article/")).toBe("/actualites/mon-article");
    expect(stripTrailingSlash("/evenements///")).toBe("/evenements");
    expect(stripTrailingSlash("///")).toBe("/");
    expect(stripTrailingSlash("//evil.com/")).toBe("/evil.com");
    expect(stripTrailingSlash("/ingest/")).toBeNull();
    expect(stripTrailingSlash("/ingest/e/")).toBeNull();
    expect(stripTrailingSlash("/ingestion/")).toBe("/ingestion");
  });
});

describe("manifest", () => {
  it("nomme l'app et pointe vers des icônes qui existent", () => {
    const manifest = buildManifest();
    expect(manifest.name).toBe("Bundle Events");
    expect(manifest.lang).toBe("fr");
    expect(manifest.icons).toEqual([
      { src: "/favicon/web-app-manifest-192x192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/favicon/web-app-manifest-192x192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/favicon/web-app-manifest-512x512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/favicon/web-app-manifest-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/favicon/logo-star.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ]);
  });
});

describe("JSON-LD", () => {
  it("décrit l'organisation, le site et l'application avec des URL absolues et les variantes de nom", () => {
    const graph = buildJsonLd(BASE)["@graph"];
    expect(graph.map((n) => n["@type"])).toEqual(["Organization", "WebSite", "WebApplication"]);
    expect(graph[0]).toMatchObject({
      url: `${BASE}/`,
      name: "Bundle Events",
      alternateName: expect.arrayContaining(["Bundle Event", "bundle-event", "bundle-events", "bundleevent"]),
    });
    expect(graph[1]).toMatchObject({
      url: `${BASE}/`,
      name: "Bundle Events",
      alternateName: expect.arrayContaining(["Bundle Event", "bundle-event", "bundle-events", "bundleevent"]),
    });
  });

  it("échappe < pour qu'aucune donnée ne puisse fermer la balise script", () => {
    expect(serializeJsonLd({ name: "</script><script>alert(1)</script>" })).not.toContain("<");
  });
});

describe("llms.txt", () => {
  it("suit le format llms.txt avec des liens absolus", () => {
    const txt = buildLlmsTxt(BASE);
    expect(txt.startsWith("# Bundle Events\n\n> ")).toBe(true);
    expect(txt).toContain(`[Accueil et recherche](${BASE}/)`);
    expect(txt).toContain(`[Événements à venir](${BASE}/evenements)`);
    expect(txt).toContain(`[Actualités](${BASE}/actualites)`);
    expect(txt).toContain(`[Confidentialité](${BASE}/confidentialite)`);
    expect(txt).toContain("## Questions fréquentes");
    expect(txt).toContain("Faut-il un compte ?");
  });
});

describe("JSON-LD des événements", () => {
  const S = "https://schema.org/";
  const event: Venue = {
    id: "oa-1",
    name: "Festival",
    address: "Parc des expositions, Nantes",
    city: "Nantes",
    coords: { lat: 47.26, lng: -1.53 },
    dateLabel: "Du 8 au 10 décembre",
    startDate: "2026-12-08",
    endDate: "2026-12-10",
  };

  const concert: Venue = {
    id: "tm-1",
    name: "Orelsan",
    address: "Le Dôme Marseille, 48 avenue Saint-Just, 13004 Marseille",
    city: "Marseille",
    coords: { lat: 43.3158, lng: 5.4038 },
    dateLabel: "Mercredi 2 décembre, 19h30",
    startDate: "2026-12-02",
    endDate: "2026-12-02",
    details: {
      venueName: "Le Dôme Marseille",
      description: "Ouverture des portes à 18h30.",
      image: "https://s1.ticketm.net/dam/a/orelsan_16_9.jpg",
      url: "https://www.ticketmaster.fr/fr/manifestation/orelsan-billet/idmanif/1",
      status: "scheduled",
      performers: ["Orelsan"],
      organizer: "Live Nation",
      price: { min: 45, currency: "EUR" },
    },
  };

  const items = (venues: Venue[]) => (buildEventsJsonLd(venues)?.itemListElement ?? []) as Record<string, unknown>[];

  it("remplit tous les champs recommandés quand le fournisseur les donne", () => {
    expect(buildEventsJsonLd([concert])).toEqual({
      "@context": "https://schema.org",
      "@type": "ItemList",
      itemListElement: [
        {
          "@type": "Event",
          name: "Orelsan",
          startDate: "2026-12-02",
          endDate: "2026-12-02",
          eventStatus: `${S}EventScheduled`,
          eventAttendanceMode: `${S}OfflineEventAttendanceMode`,
          location: { "@type": "Place", name: "Le Dôme Marseille", address: concert.address },
          description: "Ouverture des portes à 18h30.",
          image: ["https://s1.ticketm.net/dam/a/orelsan_16_9.jpg"],
          performer: [{ "@type": "PerformingGroup", name: "Orelsan" }],
          organizer: { "@type": "Organization", name: "Live Nation" },
          offers: {
            "@type": "Offer",
            url: "https://www.ticketmaster.fr/fr/manifestation/orelsan-billet/idmanif/1",
            price: 45,
            priceCurrency: "EUR",
          },
        },
      ],
    });
  });

  it("complète un événement sans détails avec ce qui est affiché sur la carte", () => {
    expect(buildEventsJsonLd([event, { ...event, name: "Concert", endDate: event.startDate }])).toEqual({
      "@context": "https://schema.org",
      "@type": "ItemList",
      itemListElement: [
        {
          "@type": "Event",
          name: "Festival",
          startDate: "2026-12-08",
          endDate: "2026-12-10",
          eventStatus: `${S}EventScheduled`,
          eventAttendanceMode: `${S}OfflineEventAttendanceMode`,
          location: { "@type": "Place", address: event.address },
          description: "Festival : Du 8 au 10 décembre, Parc des expositions, Nantes.",
        },
        {
          "@type": "Event",
          name: "Concert",
          startDate: "2026-12-08",
          endDate: "2026-12-08",
          eventStatus: `${S}EventScheduled`,
          eventAttendanceMode: `${S}OfflineEventAttendanceMode`,
          location: { "@type": "Place", address: event.address },
          description: "Concert : Du 8 au 10 décembre, Parc des expositions, Nantes.",
        },
      ],
    });
  });

  it("met la date de début en date de fin quand la fin manque ou précède le début", () => {
    const [noEnd, before] = items([
      { ...event, endDate: undefined },
      { ...event, endDate: "2026-12-01" },
    ]);
    expect(noEnd.endDate).toBe("2026-12-08");
    expect(before.endDate).toBe("2026-12-08");
  });

  it("nomme le lieu dans la description générée quand il est connu", () => {
    const [item] = items([{ ...concert, details: { venueName: "Le Dôme Marseille" } }]);
    expect(item.description).toBe("Orelsan : Mercredi 2 décembre, 19h30, Le Dôme Marseille.");
  });

  it("traduit le statut en valeur schema.org", () => {
    const statuses = (["scheduled", "cancelled", "postponed", "rescheduled"] as const).map(
      (status) => items([{ ...event, details: { status } }])[0].eventStatus
    );
    expect(statuses).toEqual([`${S}EventScheduled`, `${S}EventCancelled`, `${S}EventPostponed`, `${S}EventRescheduled`]);
  });

  it("ne déclare pas un événement en ligne, faute de lien vers le lieu virtuel", () => {
    expect(buildEventsJsonLd([{ ...event, details: { attendance: "online" } }])).toBeNull();
    expect(buildEventsJsonLd([{ ...event, details: { status: "movedOnline" } }])).toBeNull();
  });

  it("déclare un événement mixte pour sa partie sur place", () => {
    const [item] = items([{ ...event, details: { attendance: "mixed" } }]);
    expect(item.eventAttendanceMode).toBe(`${S}OfflineEventAttendanceMode`);
    expect(item.location).toEqual({ "@type": "Place", address: event.address });
  });

  it("nettoie la description du fournisseur et la limite à 300 caractères", () => {
    const [html, long] = items([
      { ...event, details: { description: "<p>Une   soirée\n<b>unique</b> &amp; festive</p>" } },
      { ...event, details: { description: "a".repeat(400) } },
    ]);
    expect(html.description).toBe("Une soirée unique & festive");
    expect(String(long.description).length).toBeLessThanOrEqual(300);
    expect(String(long.description).endsWith("…")).toBe(true);
  });

  it("n'accepte que des liens https pour l'image et la billetterie", () => {
    const [item] = items([
      { ...concert, details: { ...concert.details, image: "http://exemple.fr/a.jpg", url: "javascript:alert(1)" } },
    ]);
    expect(item.image).toBeUndefined();
    expect(item.offers).toBeUndefined();
  });

  it("propose l'offre sans prix quand seul le lien de billetterie est connu", () => {
    const [item] = items([{ ...concert, details: { ...concert.details, price: undefined } }]);
    expect(item.offers).toEqual({ "@type": "Offer", url: concert.details?.url });
  });

  it("ne déclare pas comme événement les billets d'un lieu ouvert en permanence", () => {
    const names = [
      "AQUARIUM DE PARIS - AQUARIUM DE PARIS - BASSE SAISON",
      "Musée - haute saison",
      "Zoo – basse-saison",
      "GREVIN - BILLET DATE 2026",
      "GRÉVIN - BILLET DATÉ",
      "Grévin - billet non daté",
      "COLL. PERMANENTES & EXPO. TEMPORAIRES",
      "Collections permanentes",
      "OM STADIUM TOUR - VISITE GUIDEE - OM STADIUM TOUR",
      "ANDY WARHOL - ENTRÉE SIMPLE",
      "EXPOSITION ROBERT DOISNEAU",
      "Visite guidée : Les coulisses de l'Aquarium tropical",
      "MUSE - STADIUM TOUR 2026",
      "Def Leppard & Mötley Crüe - The Stadium Tour",
      "HELLFEST - BILLET DATÉ VENDREDI",
      "Haute saison",
      "Orelsan",
    ];
    expect(items(names.map((name) => ({ ...event, name }))).map((i) => i.name)).toEqual([
      "ANDY WARHOL - ENTRÉE SIMPLE",
      "EXPOSITION ROBERT DOISNEAU",
      "Visite guidée : Les coulisses de l'Aquarium tropical",
      "MUSE - STADIUM TOUR 2026",
      "Def Leppard & Mötley Crüe - The Stadium Tour",
      "HELLFEST - BILLET DATÉ VENDREDI",
      "Haute saison",
      "Orelsan",
    ]);
  });

  it("ignore les cartes sans lieu ou date affichée et les dates impossibles", () => {
    expect(buildEventsJsonLd([
      { ...event, address: "" },
      { ...event, dateLabel: undefined },
      { ...event, startDate: undefined },
      { ...event, startDate: "2026-02-30" },
      { ...event, name: "GREVIN - BILLET DATE 2026" },
    ])).toBeNull();
  });

  it("garde le JSON-LD sûr même si une description contient une balise", () => {
    // Encoded tags survive the text cleaning as real "<", so only the serialization keeps them inert.
    const jsonLd = buildEventsJsonLd([{ ...event, details: { description: "&lt;/script&gt;&lt;script&gt;alert(1)&lt;/script&gt;" } }]);
    expect(JSON.stringify(jsonLd)).toContain("</script>");
    expect(serializeJsonLd(jsonLd)).not.toContain("<");
  });
});
