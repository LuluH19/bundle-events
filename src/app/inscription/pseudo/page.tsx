import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthPageShell } from "@/src/components/auth/AuthPageShell";
import { PseudoForm } from "@/src/components/auth/PseudoForm";
import { authConfig } from "@/src/config/auth";
import { getSupabaseSession } from "@/src/lib/supabase/session";
import { normalizePseudo, safeReturnPath, suggestPseudo } from "@/src/utils/auth";
import { NOINDEX_ROBOTS } from "@/src/utils/seo";

export const metadata: Metadata = {
  title: "Choisir mon pseudo",
  robots: NOINDEX_ROBOTS,
};

type Props = { searchParams: Promise<{ suite?: string }> };

export default async function PseudoPage({ searchParams }: Props) {
  const next = safeReturnPath((await searchParams).suite);
  const supabase = await getSupabaseSession();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!user) redirect(authConfig.loginPath);
  if (normalizePseudo(user.user_metadata?.pseudo)) redirect(next);

  return (
    <AuthPageShell title="Plus qu'une étape" lead="Ton compte est créé. Choisis le pseudo qui s'affichera dessus.">
      <PseudoForm suggestion={suggestPseudo(user.user_metadata)} next={next} />
    </AuthPageShell>
  );
}
