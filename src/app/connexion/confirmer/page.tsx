import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isLoginToken } from "@/src/utils/auth";
import { NOINDEX_ROBOTS } from "@/src/utils/seo";

export const metadata: Metadata = {
  title: "Connexion",
  robots: NOINDEX_ROBOTS,
};

type Props = { searchParams: Promise<{ jeton?: string }> };

export default async function LegacyConfirmPage({ searchParams }: Props) {
  const { jeton } = await searchParams;
  redirect(isLoginToken(jeton) ? "/connexion?mode=inscription" : "/connexion");
}
