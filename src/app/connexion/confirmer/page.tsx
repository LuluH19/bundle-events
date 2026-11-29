import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/src/components/layout/Header";
import { Footer } from "@/src/components/layout/Footer";
import { IconArrow } from "@/src/components/ui";
import { isLoginToken } from "@/src/utils/auth";

export const metadata: Metadata = {
  title: "Connexion — Bundle Events",
  robots: { index: false, follow: false },
  referrer: "same-origin",
};

type Props = { searchParams: Promise<{ jeton?: string; erreur?: string }> };

export default async function ConfirmLoginPage({ searchParams }: Props) {
  const { jeton, erreur } = await searchParams;
  const valid = !erreur && isLoginToken(jeton);

  return (
    <div className="flex min-h-screen flex-col bg-page">
      <Header />
      <main className="flex flex-1 items-center justify-center px-4 py-16">
        <div className="w-full max-w-md rounded-3xl bg-white p-8 ring-1 ring-line">
          {valid ? (
            <>
              <h1 className="font-display text-[28px] font-extrabold leading-tight text-ink">Plus qu&apos;un clic</h1>
              <p className="mt-2 text-[15px] leading-relaxed text-slate-500">
                Confirme ta connexion pour retrouver tous tes voyages sur cet appareil.
              </p>
              <form action="/api/auth/confirm" method="post" className="mt-6">
                <input type="hidden" name="jeton" value={jeton} />
                <button
                  type="submit"
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-billet px-5 text-[15px] font-bold text-white transition-colors hover:bg-billet-600"
                >
                  Me connecter <IconArrow size={16} />
                </button>
              </form>
            </>
          ) : (
            <>
              <h1 className="font-display text-[28px] font-extrabold leading-tight text-ink">Ce lien ne marche plus</h1>
              <p className="mt-2 text-[15px] leading-relaxed text-slate-500">
                Il a déjà servi ou il a expiré. Demande un nouveau lien depuis « Se connecter », en haut de la page d&apos;accueil.
              </p>
              <Link
                href="/"
                className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-nuit px-5 text-[15px] font-bold text-white transition-colors hover:bg-ink"
              >
                Retour à l&apos;accueil <IconArrow size={16} />
              </Link>
            </>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
