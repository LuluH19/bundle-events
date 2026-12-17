import type { Metadata } from "next";
import Link from "next/link";
import { HomeClient } from "@/src/components/HomeClient";
import { HeroBackground } from "@/src/components/HeroBackground";
import { Footer } from "@/src/components/layout/Footer";
import { Header } from "@/src/components/layout/Header";
import { IconArrow, IconSearch, IconShare, IconSliders } from "@/src/components/ui";
import { searchEventIdeas } from "@/src/services/event-search";
import { getAllNews } from "@/src/services/news";
import { EVENT_CITIES } from "@/src/utils/constants/cities";
import { withBudget } from "@/src/utils/fallback";
import { bindPunctuation } from "@/src/utils/format";
import { formatNewsDate, NEWS_PATH, readingMinutes } from "@/src/utils/news";

export const revalidate = 21600;

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

const REASONS = [
  { icon: IconSearch, title: "Une recherche au lieu de cinq sites", text: "Trajet porte à porte, hôtel et retour réunis, sans jongler entre les onglets." },
  { icon: IconSliders, title: "Un voyage complet, tout est modifiable", text: "On te propose le plus rapide, le moins cher ou le plus vert. Tu changes ce que tu veux." },
  { icon: IconShare, title: "Un lien pour toute ta bande", text: "Partage ton voyage en un lien ou un QR code. Chacun voit le même plan." },
];

const FEATURED_VENUES = [
  "Paris (Accor Arena, Stade de France, Paris La Défense Arena)",
  "Lyon (LDLC Arena, Groupama Stadium)",
  "Marseille (Le Dôme, Orange Vélodrome)",
  "Lille, Bordeaux, Toulouse, Nantes et Strasbourg",
];

export default async function Home() {
  const [initialIdeas, allNews] = await Promise.all([
    withBudget(searchEventIdeas(EVENT_CITIES).catch(() => []), 3000, []),
    withBudget(getAllNews().catch(() => []), 2000, []),
  ]);
  const latestNews = allNews.slice(0, 3);
  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      <main className="flex-1">
        <HomeClient
          initialIdeas={initialIdeas.length ? initialIdeas : undefined}
          heroBackground={<HeroBackground />}
          heroHeading={
            <>
              <span className="eyebrow text-white/70">Concerts · matchs · festivals</span>
              <h1 className="mt-3 max-w-[16ch] font-display text-[40px] font-extrabold leading-[1] tracking-[-0.02em] text-white md:text-[64px]">
                Tu as ton billet ? On s&apos;occupe du reste.
              </h1>
            </>
          }
          reasons={
            <section className="mx-auto max-w-6xl px-4 pt-12 md:px-8">
              <div className="grid gap-3 md:grid-cols-3">
                {REASONS.map((r) => (
                  <div key={r.title} className="grid gap-1.5 rounded-2xl bg-white p-5 ring-1 ring-line">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-ember-soft text-ember">
                      <r.icon size={20} />
                    </span>
                    <b className="text-[16px] text-ink">{r.title}</b>
                    <p className="text-[14px] text-slate-500">{r.text}</p>
                  </div>
                ))}
              </div>
            </section>
          }
        />

        <section aria-labelledby="home-guide" className="mx-auto max-w-6xl px-4 pb-12 pt-4 md:px-8">
          <div className="grid gap-6 rounded-2xl bg-white p-6 ring-1 ring-line md:grid-cols-2 md:p-8">
            <div>
              <span className="eyebrow text-ember-ink">Comment ça marche</span>
              <h2 id="home-guide" className="mt-2 font-display text-[24px] font-extrabold leading-snug text-ink">
                Tout ton déplacement événementiel, de ta porte à la salle
              </h2>
              <p className="mt-3 text-[15px] leading-relaxed text-slate-600">
                Bundle Events assemble ton trajet aller-retour en train SNCF, en bus (FlixBus, BlaBlaCar Bus), en avion ou en voiture avec un hôtel proche de la salle — ou un aller-retour dans la journée quand tu préfères rentrer le soir même.
              </p>
              <p className="mt-3 text-[15px] leading-relaxed text-slate-600">
                Le service est gratuit et sans frais cachés : tu compares selon le temps, le prix ou le CO₂, tu ajustes chaque étape, puis tu réserves directement chez le transporteur ou l&apos;hôtel.
              </p>
            </div>
            <div className="flex flex-col justify-between gap-4 border-t border-line pt-5 md:border-l md:border-t-0 md:pl-8 md:pt-0">
              <div>
                <h3 className="font-display text-[17px] font-extrabold text-ink">
                  Salles, stades et festivals partout en France
                </h3>
                <ul className="mt-3 grid gap-1.5 text-[14px] text-slate-600">
                  {FEATURED_VENUES.map((item) => (
                    <li key={item}>· {item}</li>
                  ))}
                </ul>
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-2 pt-2">
                <Link href="/evenements" className="inline-flex items-center gap-1.5 text-[14px] font-bold text-ink hover:text-billet">
                  Parcourir les événements à venir <IconArrow size={14} />
                </Link>
                <Link href={NEWS_PATH} className="inline-flex items-center gap-1.5 text-[14px] font-bold text-ink hover:text-billet">
                  Lire le journal des trajets <IconArrow size={14} />
                </Link>
              </div>
            </div>
          </div>
        </section>

        {latestNews.length > 0 && (
          <section aria-labelledby="home-news" className="mx-auto max-w-6xl px-4 pb-16 md:px-8">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <span className="eyebrow text-ember-ink">Le journal de la route</span>
                <h2 id="home-news" className="mt-1 font-display text-[24px] font-extrabold text-ink">
                  Dernières actualités
                </h2>
              </div>
              <Link href={NEWS_PATH} className="inline-flex items-center gap-1.5 text-[14px] font-bold text-ink hover:text-billet">
                Toutes les actualités <IconArrow size={14} />
              </Link>
            </div>
            <ul className="mt-5 grid gap-4 md:grid-cols-3">
              {latestNews.map((a) => (
                <li key={a.slug}>
                  <article className="relative flex h-full flex-col rounded-2xl bg-white p-5 ring-1 ring-line transition-shadow hover:ring-ink/40">
                    <p className="text-[13px] text-slate-500">
                      <time dateTime={a.publishedAt}>{formatNewsDate(a.publishedAt)}</time> · {readingMinutes(a)} min de lecture
                    </p>
                    <h3 className="mt-2 font-display text-[18px] font-extrabold leading-snug text-ink">
                      <Link href={`${NEWS_PATH}/${a.slug}`} className="after:absolute after:inset-0 after:rounded-2xl hover:text-billet">
                        {bindPunctuation(a.title)}
                      </Link>
                    </h3>
                    <p className="mt-2 text-[14px] text-slate-500">{a.description}</p>
                    <span aria-hidden className="mt-auto inline-flex items-center gap-1.5 pt-4 text-[14px] font-bold text-ink">
                      Lire l&apos;article <IconArrow size={14} />
                    </span>
                  </article>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
      <Footer bottomSpace="none" />
    </div>
  );
}
