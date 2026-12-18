import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminShell } from "@/src/components/admin/AdminShell";
import { DeleteNewsButton } from "@/src/components/admin/DeleteNewsButton";
import { adminConfig } from "@/src/config/admin";
import { getCurrentAdmin } from "@/src/lib/supabase/session";
import { listAdminNews } from "@/src/services/news-admin";
import { formatNewsDate, isNewsPublished, NEWS_PATH, newsToday } from "@/src/utils/news";

export const dynamic = "force-dynamic";

export default async function AdminNewsPage() {
  // Not an admin, or signed out: the page does not exist for them.
  if (!(await getCurrentAdmin())) notFound();
  const { items, dbError } = await listAdminNews();
  const today = newsToday();

  return (
    <AdminShell title="Actualités" lead="Un article apparaît sur /actualites, dans le sitemap et dans Google à sa date de publication. Une date future le programme.">
      <Link
        href={`${adminConfig.newsPath}/nouveau`}
        className="inline-flex items-center justify-center rounded-full bg-ember px-6 py-3.5 text-[15px] font-semibold text-white hover:bg-ember-600"
      >
        Nouvel article
      </Link>

      {dbError && (
        <p role="alert" className="mt-6 rounded-xl bg-billet-soft px-3 py-2.5 text-[13px] font-medium text-ember-ink">
          La base des actualités ne répond pas (table news_articles absente ?). Seuls les articles en fichier sont listés.
        </p>
      )}

      {items.length === 0 ? (
        <p className="mt-8 text-[15px] text-slate-500">Aucun article pour l&apos;instant.</p>
      ) : (
        <ul className="mt-8 grid gap-3">
          {items.map(({ article, source }) => (
            <li key={article.slug} className="flex gap-4 rounded-2xl bg-white p-5 ring-1 ring-line">
              {article.cover ? (
                <Image
                  src={article.cover.src}
                  alt=""
                  width={article.cover.width}
                  height={article.cover.height}
                  sizes="96px"
                  className="hidden h-20 w-24 shrink-0 rounded-xl bg-mist object-cover sm:block"
                />
              ) : (
                <span className="hidden h-20 w-24 shrink-0 items-center justify-center rounded-xl bg-mist text-center text-[11px] text-slate-500 sm:flex">
                  Sans image
                </span>
              )}
              <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-[13px] text-slate-500">
                <time dateTime={article.publishedAt}>{formatNewsDate(article.publishedAt)}</time>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${source === "admin" ? "bg-ok-soft text-ok" : "bg-mist text-slate-500"}`}>
                  {source === "admin" ? "Admin" : "Fichier du dépôt"}
                </span>
                {!isNewsPublished(article, today) && (
                  <span className="rounded-full bg-billet-soft px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-ember-ink">Programmé</span>
                )}
              </p>
              <h2 className="mt-1 font-display text-[19px] font-extrabold leading-snug text-ink">{article.title}</h2>
              <div className="mt-3 flex flex-wrap items-center gap-4">
                {isNewsPublished(article, today) ? (
                  <Link href={`${NEWS_PATH}/${article.slug}`} className="text-[14px] font-semibold text-ink underline hover:text-billet">
                    Voir
                  </Link>
                ) : (
                  <span className="text-[13px] text-slate-500">Visible le {formatNewsDate(article.publishedAt)}</span>
                )}
                {source === "admin" ? (
                  <>
                    <Link href={`${adminConfig.newsPath}/${article.slug}`} className="text-[14px] font-semibold text-ink underline hover:text-billet">
                      Modifier
                    </Link>
                    <DeleteNewsButton slug={article.slug} title={article.title} />
                  </>
                ) : (
                  <span className="text-[13px] text-slate-500">Se modifie par une pull request</span>
                )}
              </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </AdminShell>
  );
}
