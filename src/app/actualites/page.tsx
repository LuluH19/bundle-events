import type { Metadata } from "next";
import Link from "next/link";
import { PageShell } from "@/src/components/layout/PageShell";
import Image from "next/image";
import { IconArrow } from "@/src/components/ui";
import { getAllNews } from "@/src/services/news";
import { bindPunctuation } from "@/src/utils/format";
import { formatNewsDate, NEWS_PATH, readingMinutes } from "@/src/utils/news";
import { buildPageMetadata } from "@/src/utils/seo";

const TITLE = "Actualités concerts, festivals et transports";
const DESCRIPTION =
  "Dates de festivals, billets de train, grèves, bons plans : l'actualité utile pour aller à ton concert, ton match ou ton festival, par l'équipe Bundle Events.";

export const metadata: Metadata = buildPageMetadata({
  title: TITLE,
  description: DESCRIPTION,
  path: NEWS_PATH,
});

// Admin changes revalidate on demand; this is only a safety net.
export const revalidate = 3600;

export default async function NewsIndexPage() {
  const articles = await getAllNews();

  return (
    <PageShell crumbs={[{ href: "/", label: "Accueil" }, { label: "Actualités" }]}>
      <section className="mx-auto max-w-6xl px-4 pb-16 pt-6 md:px-8">
        <span className="eyebrow text-ember-ink">Le journal de la route</span>
        <h1 className="mt-2 font-display text-[34px] font-extrabold leading-tight text-ink md:text-[48px]">Actualités</h1>
        <p className="mt-3 max-w-2xl text-[16px] text-slate-500">
          Dates de festivals, billets de train, grèves : ce qu&apos;il faut savoir pour aller à ton concert, ton match ou ton festival.
        </p>

        {articles.length === 0 ? (
          <p className="mt-8 text-[15px] text-slate-500">Aucune actualité pour l&apos;instant.</p>
        ) : (
          <ul className="mt-8 grid gap-4 md:grid-cols-2">
            {articles.map((a) => (
              <li key={a.slug}>
                <article className="relative flex h-full flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-line transition-shadow hover:ring-ink/40">
                  {a.cover && (
                    <Image
                      src={a.cover.src}
                      alt=""
                      width={a.cover.width}
                      height={a.cover.height}
                      sizes="(min-width: 768px) 560px, 100vw"
                      className="aspect-[16/9] w-full bg-mist object-cover"
                    />
                  )}
                  <div className="flex flex-1 flex-col p-5">
                  <p className="text-[13px] text-slate-500">
                    <time dateTime={a.publishedAt}>{formatNewsDate(a.publishedAt)}</time> · {readingMinutes(a)} min de lecture
                  </p>
                  <h2 className="mt-2 font-display text-[21px] font-extrabold leading-snug text-ink">
                    <Link href={`${NEWS_PATH}/${a.slug}`} className="after:absolute after:inset-0 after:rounded-2xl hover:text-billet">
                      {bindPunctuation(a.title)}
                    </Link>
                  </h2>
                  <p className="mt-2 text-[15px] text-slate-500">{a.description}</p>
                  <Link
                    href={`${NEWS_PATH}/${a.slug}`}
                    aria-label={`Lire l'article : ${a.title}`}
                    className="relative mt-auto flex items-center gap-1.5 pt-4 text-[14px] font-bold text-ink hover:text-billet"
                  >
                    Lire l&apos;article <IconArrow size={14} />
                  </Link>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        )}
      </section>
    </PageShell>
  );
}
