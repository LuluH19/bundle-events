import type { Metadata } from "next";
import { AuthPageShell } from "@/src/components/auth/AuthPageShell";
import { LinkExpired } from "@/src/components/auth/LinkExpired";
import { ResetPasswordForm } from "@/src/components/auth/ResetPasswordForm";
import { isLoginToken } from "@/src/utils/auth";
import { NOINDEX_ROBOTS } from "@/src/utils/seo";

export const metadata: Metadata = {
  title: "Nouveau mot de passe",
  robots: NOINDEX_ROBOTS,
  referrer: "same-origin",
};

type Props = { searchParams: Promise<{ jeton?: string }> };

export default async function NewPasswordPage({ searchParams }: Props) {
  const { jeton } = await searchParams;

  if (!isLoginToken(jeton)) {
    return (
      <AuthPageShell title="Ce lien ne marche plus" lead="Il a déjà servi ou il a expiré. Demande un nouveau lien pour changer ton mot de passe.">
        <LinkExpired retry="/connexion?mode=oubli" label="Recevoir un nouveau lien" />
      </AuthPageShell>
    );
  }

  return (
    <AuthPageShell title="Nouveau mot de passe" lead="Choisis un nouveau mot de passe. Tu seras connecté juste après.">
      <ResetPasswordForm jeton={jeton} />
    </AuthPageShell>
  );
}
