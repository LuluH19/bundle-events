import type { Metadata } from "next";
import { HomeClient } from "@/src/components/HomeClient";
import { HeroBackground } from "@/src/components/HeroBackground";
import { Footer } from "@/src/components/layout/Footer";
import { Header } from "@/src/components/layout/Header";
import { IconSearch, IconShare, IconSliders } from "@/src/components/ui";
import { searchEventIdeas } from "@/src/services/event-search";
import { EVENT_CITIES } from "@/src/utils/constants/cities";
import { withBudget } from "@/src/utils/fallback";

export const revalidate = 21600;

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

const REASONS = [
  { icon: IconSearch, title: "Une recherche au lieu de cinq sites", text: "Trajet porte à porte, hôtel et retour réunis, sans jongler entre les onglets." },
  { icon: IconSliders, title: "Un voyage complet, tout est modifiable", text: "On te propose le plus rapide, le moins cher ou le plus vert. Tu changes ce que tu veux." },
  { icon: IconShare, title: "Un lien pour toute ta bande", text: "Partage ton voyage en un lien ou un QR code. Chacun voit le même plan." },
];

export default async function Home() {
  const initialIdeas = await withBudget(
    searchEventIdeas(EVENT_CITIES).catch(() => []),
    3000,
    [],
  );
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
      </main>
      <Footer bottomSpace="none" />
    </div>
  );
}
