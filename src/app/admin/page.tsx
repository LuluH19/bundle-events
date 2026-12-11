import { notFound, redirect } from "next/navigation";
import { adminConfig } from "@/src/config/admin";
import { getCurrentAdmin } from "@/src/lib/supabase/session";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  if (!(await getCurrentAdmin())) notFound();
  redirect(adminConfig.newsPath);
}
