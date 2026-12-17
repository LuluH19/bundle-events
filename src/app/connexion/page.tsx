import type { Metadata } from "next";
import { AuthPageShell } from "@/src/components/auth/AuthPageShell";
import { LoginPage } from "@/src/components/auth/LoginPage";
import { NOINDEX_ROBOTS } from "@/src/utils/seo";

export const metadata: Metadata = {
  title: "Connexion",
  robots: NOINDEX_ROBOTS,
};

type Props = { searchParams: Promise<{ mode?: string; erreur?: string }> };

export default async function ConnexionPage({ searchParams }: Props) {
  const { mode, erreur } = await searchParams;
  const initial = mode === "inscription" ? "signup" : mode === "oubli" ? "forgot" : "login";
  return (
    <AuthPageShell title="Ton compte Bundle Events" lead="Connecte-toi pour retrouver tous tes voyages, sur tous tes appareils.">
      <LoginPage initialMode={initial} googleFailed={erreur === "google"} />
    </AuthPageShell>
  );
}
