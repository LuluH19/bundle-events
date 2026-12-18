import type { Metadata } from "next";
import Link from "next/link";
import { PageShell } from "@/src/components/layout/PageShell";
import { EventsBrowser } from "@/src/components/EventsBrowser";
import { eventsConfig } from "@/src/config";
import { listCityEvents } from "@/src/services/event-search";
import { EVENT_CITIES } from "@/src/utils/constants/cities";
import { withBudget } from "@/src/utils/fallback";
import { buildEventsJsonLd, buildPageMetadata, serializeJsonLd } from "@/src/utils/seo";

export const revalidate = 21600;

const TITLE = "Concerts, festivals et matchs à venir en France";
const DESCRIPTION =
  "Les concerts, festivals, spectacles et matchs à venir à Paris, Lyon, Marseille, Bordeaux, Lille, Toulouse et Nantes. Choisis ton événement, on organise le voyage.";

export const metadata: Metadata = buildPageMetadata({
  title: TITLE,
  description: DESCRIPTION,
  path: "/evenements",
});

export default async function EventsPage() {
  const loaded = await withBudget(
    listCityEvents(EVENT_CITIES, eventsConfig.eventsPageLimit).catch(() => []),
    4000,
    []
  );
  const groups = loaded.some((g) => g.events.length > 0) ? loaded : [];

  const jsonLd = buildEventsJsonLd(groups.flatMap((group) => group.events));

  return (
    <PageShell crumbs={[{ href: "/", label: "Accueil" }, { label: "Événements" }]}>
      {jsonLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />
      )}
      <section className="mx-auto max-w-6xl px-4 pb-16 pt-6 md:px-8">
        <span className="eyebrow text-ember-ink">Concerts · matchs · festivals</span>
        <h1 className="mt-2 font-display text-[34px] font-extrabold leading-tight text-ink md:text-[48px]">Les événements à venir</h1>
        <p className="mt-3 max-w-2xl text-[16px] text-slate-500">
          Choisis un événement : on te propose le trajet de porte à porte, un hôtel près de la salle et le retour.
        </p>

        {groups.length === 0 && (
          <p className="mt-8 text-[15px] text-slate-500">
            On n&apos;a pas pu charger les événements pour l&apos;instant.{" "}
            <Link href="/" className="font-semibold text-ink underline hover:text-billet">
              Cherche directement ta salle
            </Link>
            .
          </p>
        )}

        <EventsBrowser groups={groups} />
      </section>
    </PageShell>
  );
}
