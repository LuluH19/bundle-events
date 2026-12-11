import { notFound } from "next/navigation";
import { AdminShell } from "@/src/components/admin/AdminShell";
import { NewsEditor } from "@/src/components/admin/NewsEditor";
import { getCurrentAdmin } from "@/src/lib/supabase/session";
import { getAdminNews } from "@/src/services/news-admin";
import { NEWS_SLUG_RE } from "@/src/utils/news";
import { todayInParis } from "@/src/utils/news-draft";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export default async function EditNewsPage({ params }: Props) {
  if (!(await getCurrentAdmin())) notFound();
  const { slug } = await params;
  // Only database articles are editable; file articles are not returned here.
  const article = NEWS_SLUG_RE.test(slug) ? await getAdminNews(slug) : null;
  if (!article) notFound();
  return (
    <AdminShell title="Modifier l'article" back>
      <NewsEditor initial={article} today={todayInParis()} />
    </AdminShell>
  );
}
