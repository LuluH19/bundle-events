import { notFound } from "next/navigation";
import { AdminShell } from "@/src/components/admin/AdminShell";
import { NewsEditor } from "@/src/components/admin/NewsEditor";
import { getCurrentAdmin } from "@/src/lib/supabase/session";
import { todayInParis } from "@/src/utils/news-draft";

export const dynamic = "force-dynamic";

export default async function NewNewsPage() {
  if (!(await getCurrentAdmin())) notFound();
  return (
    <AdminShell title="Nouvel article" back>
      <NewsEditor today={todayInParis()} />
    </AdminShell>
  );
}
