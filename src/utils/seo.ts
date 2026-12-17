import type { Metadata, MetadataRoute } from "next";
import { siteConfig } from "@/src/config";
import type { EventStatus, Venue } from "@/src/types";
import { EVENT_DESCRIPTION_MAX_LENGTH } from "@/src/utils/event-details";
import { cleanText, httpsUrl } from "@/src/utils/format";

export const DEFAULT_OG_IMAGE = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: "Bundle Events : ton trajet, ton hôtel et ton retour pour ton concert, ton match ou ton festival",
  type: "image/png",
} as const;

export const NOINDEX_ROBOTS: NonNullable<Metadata["robots"]> = {
  index: false,
  follow: false,
  googleBot: { index: false, follow: false },
};

/**
 * Next.js shallow-merges `openGraph` and `twitter` across layouts and pages, so overriding
 * `openGraph` on a child page drops the root layout's `locale`, `siteName`, and root
 * `opengraph-image`, while leaving `twitter.title` / `twitter.description` stuck on the home values.
 */
export function buildPageMetadata({
  title,
  description,
  path,
}: {
  title: string;
  description: string;
  path: string;
}): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      locale: siteConfig.locale,
      siteName: siteConfig.name,
      url: path,
      title,
      description,
      images: [DEFAULT_OG_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [DEFAULT_OG_IMAGE],
    },
  };
}

export const AI_CRAWLERS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot-Extended",
  "CCBot",
  "Meta-ExternalAgent",
  "MistralAI-User",
];

const PRIVATE_PATHS = ["/api/", "/ingest/", "/connexion", "/inscription/", "/compte", "/admin"];

export function buildRobots(baseUrl: string = siteConfig.url): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: PRIVATE_PATHS },
      { userAgent: AI_CRAWLERS, allow: ["/", "/llms.txt"], disallow: PRIVATE_PATHS },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}

export interface SitemapArticle {
  slug: string;
  publishedAt: string;
  updatedAt?: string;
}

/**
 * `skipTrailingSlashRedirect: true` in `next.config.ts` is needed for the PostHog `/ingest` proxy,
 * which turns off Next.js's automatic trailing-slash redirects site-wide. Strip trailing slashes
 * from every other path so search engines don't index duplicate URLs (`/evenements/` vs `/evenements`).
 */
export function stripTrailingSlash(pathname: string): string | null {
  if (pathname.length <= 1 || !pathname.endsWith("/")) return null;
  if (/^\/ingest(\/|$)/.test(pathname)) return null;
  const trimmed = pathname.replace(/\/+$/, "");
  // Collapse leading slashes so paths like `//example.com/` can never form a protocol-relative URL.
  const normalized = trimmed.replace(/^\/+/, "/");
  return normalized || "/";
}

export function buildSitemap(
  baseUrl: string = siteConfig.url,
  now: Date = new Date(),
  articles: SitemapArticle[] = []
): MetadataRoute.Sitemap {
  const latest = articles.map((a) => a.updatedAt ?? a.publishedAt).sort().at(-1);
  return [
    // Next.js renders the root canonical as `origin` without a trailing slash when `trailingSlash` is false.
    { url: baseUrl, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${baseUrl}/evenements`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${baseUrl}/actualites`, lastModified: latest ? new Date(latest) : now, changeFrequency: "daily", priority: 0.8 },
    ...articles.map((a) => ({
      url: `${baseUrl}/actualites/${a.slug}`,
      lastModified: new Date(a.updatedAt ?? a.publishedAt),
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    { url: `${baseUrl}/confidentialite`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
    { url: `${baseUrl}/cookies`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
  ];
}

export function buildManifest(): MetadataRoute.Manifest {
  return {
    name: siteConfig.name,
    short_name: siteConfig.shortName,
    description: siteConfig.description,
    lang: siteConfig.language,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: siteConfig.backgroundColor,
    theme_color: siteConfig.themeColor,
    categories: ["travel", "entertainment"],
    icons: [
      { src: "/favicon/web-app-manifest-192x192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/favicon/web-app-manifest-192x192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/favicon/web-app-manifest-512x512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/favicon/web-app-manifest-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/favicon/logo-star.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
  };
}

export function buildJsonLd(baseUrl: string = siteConfig.url) {
  const organization = {
    "@type": "Organization",
    "@id": `${baseUrl}/#organization`,
    name: siteConfig.name,
    url: `${baseUrl}/`,
    logo: `${baseUrl}/favicon/web-app-manifest-512x512.png`,
  };
  return {
    "@context": "https://schema.org",
    "@graph": [
      organization,
      {
        "@type": "WebSite",
        "@id": `${baseUrl}/#website`,
        url: `${baseUrl}/`,
        name: siteConfig.name,
        description: siteConfig.description,
        inLanguage: siteConfig.language,
        publisher: { "@id": `${baseUrl}/#organization` },
      },
      {
        "@type": "WebApplication",
        "@id": `${baseUrl}/#app`,
        name: siteConfig.name,
        url: `${baseUrl}/`,
        description: siteConfig.description,
        applicationCategory: "TravelApplication",
        operatingSystem: "Web",
        inLanguage: siteConfig.language,
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
        publisher: { "@id": `${baseUrl}/#organization` },
      },
    ],
  };
}

function isEventDate(value: string | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const SCHEMA = "https://schema.org/";

const EVENT_STATUS: Record<EventStatus, string> = {
  scheduled: "EventScheduled",
  cancelled: "EventCancelled",
  postponed: "EventPostponed",
  rescheduled: "EventRescheduled",
  movedOnline: "EventMovedOnline",
};


/**
 * Ticket products of places open all year (aquarium, wax museum, permanent collections,
 * stadium tours) that providers list as events. They stay on the page but are not declared
 * as `Event`. Matched on the name, lowercased and without accents, and kept to the ticket
 * wording so that a concert ("MUSE - STADIUM TOUR 2026", "HELLFEST - BILLET DATÉ VENDREDI")
 * or a play titled "Haute saison" stays marked up.
 */
const PERMANENT_PLACE_TICKETS = [
  /[-–] (basse|haute)[ -]saison$/, // "AQUARIUM DE PARIS - BASSE SAISON", "Musée - haute saison"
  /\bbillet (non )?date( \d{4})?$/, // "GREVIN - BILLET DATÉ 2026", "Grévin - billet non daté"
  /\bcoll(ections?|\.) ?permanentes?\b/, // "Collections permanentes", "COLL. PERMANENTES & EXPO. TEMPORAIRES"
  /^(?=.*\bstadium tour\b)(?=.*\bvisite\b)/, // "OM STADIUM TOUR - VISITE GUIDEE", not a stadium concert tour
];

export function isPermanentPlaceTicket(name: string): boolean {
  const key = name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ");
  return PERMANENT_PLACE_TICKETS.some((pattern) => pattern.test(key));
}

export function buildEventsJsonLd(events: Venue[]) {
  const items = events.flatMap(({ name, address, dateLabel, startDate, endDate, details = {} }) => {
    if (!name.trim() || !address.trim() || !dateLabel?.trim() || !isEventDate(startDate)) return [];
    if (isPermanentPlaceTicket(name)) return [];
    // An online event needs a VirtualLocation with its URL, which no provider gives us.
    if (details.attendance === "online" || details.status === "movedOnline") return [];

    const venueName = details.venueName?.trim() || undefined;
    const description =
      cleanText(details.description, EVENT_DESCRIPTION_MAX_LENGTH) ||
      cleanText(`${name} : ${dateLabel}, ${venueName ?? address}.`, EVENT_DESCRIPTION_MAX_LENGTH);
    const image = httpsUrl(details.image);
    const url = httpsUrl(details.url);
    const performers = (details.performers ?? []).map((p) => p.trim()).filter(Boolean);
    const organizer = details.organizer?.trim();
    const price = details.price;
    const hasPrice = !!price && Number.isFinite(price.min) && !!price.currency?.trim();

    return [{
      "@type": "Event",
      name,
      startDate,
      endDate: isEventDate(endDate) && endDate >= startDate ? endDate : startDate,
      eventStatus: `${SCHEMA}${EVENT_STATUS[details.status ?? "scheduled"] ?? EVENT_STATUS.scheduled}`,
      // A mixed event is declared for its in-person side: the Place is all we can describe.
      eventAttendanceMode: `${SCHEMA}OfflineEventAttendanceMode`,
      location: { "@type": "Place", ...(venueName ? { name: venueName } : {}), address },
      description,
      ...(image ? { image: [image] } : {}),
      ...(performers.length > 0 ? { performer: performers.map((p) => ({ "@type": "PerformingGroup", name: p })) } : {}),
      ...(organizer ? { organizer: { "@type": "Organization", name: organizer } } : {}),
      ...(url
        ? { offers: { "@type": "Offer", url, ...(hasPrice ? { price: price.min, priceCurrency: price.currency.trim() } : {}) } }
        : {}),
    }];
  });

  if (items.length === 0) return null;

  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: items,
  };
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function buildLlmsTxt(baseUrl: string = siteConfig.url): string {
  return `# ${siteConfig.name}

> ${siteConfig.name} organise le voyage complet pour aller à un concert, un match ou un festival en France : le trajet de porte à porte, un hôtel près de la salle et le retour, proposés en une seule recherche et modifiables.

${siteConfig.name} est une application web gratuite, en français. Ce n'est pas une agence : on ne vend ni billets ni chambres. On compare et on assemble, puis chaque réservation se fait chez le transporteur ou l'hôtel via un lien direct. C'est un projet étudiant.

## Ce que fait le site

- Recherche en une fois : le point de départ (adresse, gare, ville, position actuelle ou domicile enregistré), l'événement (concert, match, festival, salle, stade ou adresse) et les dates (aller simple, aller-retour ou aller-retour dans la journée, remplies automatiquement depuis un événement).
- Trajets porte à porte en train (SNCF), bus (FlixBus, BlaBlaCar Bus), avion et voiture, filtrables par mode de transport, avec les horaires et les prix quand ils sont disponibles. L'avion n'est pas proposé quand un train relie les deux villes en moins de 2 h 30.
- Un hôtel proposé près de la salle (prix par nuit), changeable, ou aucun pour un aller-retour dans la journée.
- Trois critères pour le voyage proposé : le plus rapide, le moins cher ou le plus vert (CO2).
- Réservation par liens directs : Trainline pour le train, FlixBus pour le bus, Kayak pour l'avion, Booking.com pour l'hôtel, Google Maps sinon.
- Partage du voyage par lien, QR code ou e-mail récapitulatif complet, sans compte obligatoire ; un compte gratuit facultatif permet d'enregistrer son adresse de domicile et de retrouver ses voyages.
- Idées de sortie filtrables par catégorie (concerts, festivals, spectacles, matchs) et par ville.

## Pages

- [Accueil et recherche](${baseUrl}/) : tout le parcours (recherche, ton voyage, réservation) part d'ici.
- [Événements à venir](${baseUrl}/evenements) : concerts, festivals, spectacles et matchs à venir dans les grandes villes ; chaque événement ouvre la recherche de voyage.
- [Actualités](${baseUrl}/actualites) : articles sur les dates de festivals, les billets de train, les grèves et l'organisation des sorties.
- [Confidentialité](${baseUrl}/confidentialite) et [Cookies](${baseUrl}/cookies) : informations sur les données et la mesure d'audience.
- Les voyages partagés ont une adresse privée de la forme ${baseUrl}/<identifiant> : ils ne sont pas indexés.

## Questions fréquentes

- Est-ce payant ? Non, le site est gratuit ; on paie seulement les billets et l'hôtel chez les partenaires.
- Faut-il un compte ? Non, tout fonctionne sans compte ; un compte gratuit facultatif permet d'enregistrer son domicile et de retrouver ses voyages.
- Peut-on réserver directement sur ${siteConfig.name} ? Non, chaque bouton « Réserver » ouvre le site du transporteur ou de l'hôtel, prérempli.
- Quels pays ? La France métropolitaine.
`;
}
