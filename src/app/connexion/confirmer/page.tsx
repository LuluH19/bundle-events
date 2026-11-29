import { redirect } from "next/navigation";
import { isLoginToken } from "@/src/utils/auth";

type Props = { searchParams: Promise<{ jeton?: string }> };

export default async function LegacyConfirmPage({ searchParams }: Props) {
  const { jeton } = await searchParams;
  redirect(isLoginToken(jeton) ? "/connexion?mode=inscription" : "/connexion");
}
