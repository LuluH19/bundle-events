import type { Metadata } from "next";
import Link from "next/link";
import { ManageCookiesButton } from "@/src/components/CookieBanner";
import { H2, LegalPage, P } from "@/src/components/layout/LegalPage";
import { authConfig, legalConfig } from "@/src/config";
import { CONSENT_COOKIE } from "@/src/utils/consent";
import { buildPageMetadata, NOINDEX_ROBOTS } from "@/src/utils/seo";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "Cookies",
    description: "Les cookies utilisés par Bundle Events, à quoi ils servent, combien de temps ils restent et comment changer ton choix.",
    path: "/cookies",
  }),
  robots: NOINDEX_ROBOTS,
};

const COOKIES = [
  {
    name: `${authConfig.sessionCookie} (et ${authConfig.sessionCookie}.0, .1…)`,
    kind: "Nécessaire",
    purpose: "Garde ta session ouverte quand tu te connectes. Illisible par les scripts de la page.",
    duration: `${legalConfig.sessionDays} jours`,
  },
  {
    name: "be-google (ou __Host-be-google)",
    kind: "Nécessaire",
    purpose: "Sécurise l'aller-retour vers Google quand tu choisis « Continuer avec Google ». Supprimé dès ton retour.",
    duration: "10 minutes au plus",
  },
  {
    name: CONSENT_COOKIE,
    kind: "Nécessaire",
    purpose: "Se souvient de ton choix sur la mesure d'audience.",
    duration: `${legalConfig.consentMonths} mois`,
  },
  {
    name: "ph_…_posthog",
    kind: "Mesure d'audience (avec ton accord)",
    purpose:
      "Identifiant aléatoire de PostHog pour compter les visites et comprendre l'usage de l'app. Si tu es connecté, relié à l'identifiant interne de ton compte (sans e-mail ni pseudo).",
    duration: "13 mois au plus",
  },
  {
    name: "_ga, _ga_…",
    kind: "Mesure d'audience (avec ton accord)",
    purpose: "Identifiant aléatoire de Google Analytics pour compter les visites et mesurer d'où elles viennent. Aucune publicité.",
    duration: "13 mois au plus",
  },
];

export default function CookiesPage() {
  return (
    <LegalPage
      title="Cookies"
      lead="Un cookie est un petit fichier déposé par le site dans ton navigateur. On en utilise peu : ceux qui font marcher le site, et des cookies de mesure d'audience si tu les acceptes."
    >
      <H2>Les cookies qu&apos;on utilise</H2>
      <div className="mt-4 overflow-hidden rounded-2xl ring-1 ring-line">
        <table className="w-full border-collapse text-left text-[14px]">
          <thead className="bg-mist text-ink">
            <tr>
              <th scope="col" className="px-4 py-3 font-bold">Nom</th>
              <th scope="col" className="hidden px-4 py-3 font-bold sm:table-cell">Type</th>
              <th scope="col" className="px-4 py-3 font-bold">Rôle et durée</th>
            </tr>
          </thead>
          <tbody className="bg-white">
            {COOKIES.map((c) => (
              <tr key={c.name} className="border-t border-line align-top">
                <td className="px-4 py-3 font-mono text-[13px] text-ink">{c.name}</td>
                <td className="hidden px-4 py-3 text-slate-500 sm:table-cell">{c.kind}</td>
                <td className="px-4 py-3 text-ink">
                  <span className="text-slate-500 sm:hidden">{c.kind}. </span>
                  {c.purpose} <span className="text-slate-500">Durée : {c.duration}.</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <P>
        La mesure d&apos;audience de notre hébergeur (Vercel Web Analytics) ne dépose aucun cookie et ne suit pas ton parcours d&apos;un site
        à l&apos;autre. Sans ton accord, ni PostHog ni Google Analytics ne sont chargés : aucun de leurs cookies n&apos;est déposé et aucune donnée d&apos;usage ne leur est envoyée.
      </P>

      <H2>Changer ton choix</H2>
      <P>Tu peux accepter ou refuser la mesure d&apos;audience à tout moment. Refuser n&apos;empêche pas d&apos;utiliser le site.</P>
      <ManageCookiesButton className="mt-4 inline-flex h-12 items-center rounded-xl bg-nuit px-5 text-[15px] font-bold text-white transition-colors hover:bg-ink" />
      <P>
        Tu peux aussi supprimer les cookies depuis les réglages de ton navigateur. Pour en savoir plus sur tes données, lis notre{" "}
        <Link href="/confidentialite" className="font-semibold underline hover:text-billet">
          politique de confidentialité
        </Link>
        .
      </P>
    </LegalPage>
  );
}
