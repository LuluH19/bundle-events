import type { Metadata } from "next";
import { AuthPageShell } from "@/src/components/auth/AuthPageShell";
import { LoginPage } from "@/src/components/auth/LoginPage";

export const metadata: Metadata = {
  title: "Connexion — Bundle Events",
  robots: { index: false, follow: false },
};

type Props = { searchParams: Promise<{ mode?: string }> };

export default async function ConnexionPage({ searchParams }: Props) {
  const { mode } = await searchParams;
  const initial = mode === "inscription" ? "signup" : mode === "oubli" ? "forgot" : "login";
  return (
    <AuthPageShell title="Ton compte Bundle Events" lead="Connecte-toi pour retrouver tous tes voyages, sur tous tes appareils.">
      <LoginPage initialMode={initial} />
    </AuthPageShell>
  );
}
