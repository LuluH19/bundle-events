import type { Metadata } from "next";
import { AuthPageShell } from "@/src/components/auth/AuthPageShell";
import { LinkExpired } from "@/src/components/auth/LinkExpired";
import { SignupCompleteForm } from "@/src/components/auth/SignupCompleteForm";
import { isLoginToken, normalizeEmail } from "@/src/utils/auth";
import { NOINDEX_ROBOTS } from "@/src/utils/seo";

export const metadata: Metadata = {
  title: "Finaliser mon inscription",
  robots: NOINDEX_ROBOTS,
  referrer: "same-origin",
};

type Props = { searchParams: Promise<{ jeton?: string; email?: string }> };

export default async function SignupCompletePage({ searchParams }: Props) {
  const { jeton, email } = await searchParams;
  const address = normalizeEmail(email);

  if (!isLoginToken(jeton) || !address) {
    return (
      <AuthPageShell title="Ce lien ne marche plus" lead="Il a déjà servi, il a expiré ou il est incomplet. Demande un nouveau lien d'inscription.">
        <LinkExpired retry="/connexion?mode=inscription" label="Recevoir un nouveau lien" />
      </AuthPageShell>
    );
  }

  return (
    <AuthPageShell title="Plus qu'une étape" lead="Choisis ton pseudo et ton mot de passe. Tu seras connecté juste après.">
      <SignupCompleteForm jeton={jeton} email={address} />
    </AuthPageShell>
  );
}
