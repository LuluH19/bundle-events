import type { Metadata } from "next";
import Link from "next/link";
import { H2, LegalPage, P, UL } from "@/src/components/layout/LegalPage";
import { legalConfig } from "@/src/config";
import { buildPageMetadata } from "@/src/utils/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Politique de confidentialité",
  description: "Quelles données Bundle Events collecte, pourquoi, combien de temps on les garde et comment exercer tes droits.",
  path: "/confidentialite",
});

export default function PrivacyPage() {
  const mail = (
    <a href={`mailto:${legalConfig.contactEmail}`} className="font-semibold underline hover:text-billet">
      {legalConfig.contactEmail}
    </a>
  );

  return (
    <LegalPage
      title="Politique de confidentialité"
      lead="On collecte le moins de données possible : juste ce qu'il faut pour te proposer ton voyage, le garder et le partager. Voici lesquelles, pourquoi et comment garder la main dessus."
    >
      <H2>Qui est responsable de tes données ?</H2>
      <P>
        Bundle Events est un projet étudiant, édité par l&apos;équipe Bundle Events. C&apos;est elle qui décide de l&apos;usage de tes
        données. Pour toute question ou demande : {mail}.
      </P>

      <H2>Quelles données, pour quoi faire ?</H2>
      <UL
        items={[
          <>
            <strong>Ton compte</strong> (facultatif) : ton adresse e-mail, ton pseudo, ton mot de passe (haché par notre prestataire
            d&apos;authentification : personne ne peut le lire) et tes dates de connexion, pour te connecter et retrouver tes voyages sur tous
            tes appareils. Ton adresse de domicile aussi, seulement si tu l&apos;enregistres, pour remplir ton point de départ. Tu peux modifier
            ton pseudo, ton mot de passe et ton adresse, ou supprimer cette dernière, depuis « Mon compte ». Base : l&apos;exécution du service que
            tu demandes. Si tu choisis « Continuer avec Google », Google nous transmet ton adresse e-mail, ton nom et l&apos;adresse de ta
            photo de profil, rangés avec ton compte. On ne reçoit jamais ton mot de passe Google et on n&apos;a accès à rien d&apos;autre.
          </>,
          <>
            <strong>Tes voyages</strong> : le lieu de départ, l&apos;événement, les dates, le trajet et l&apos;hôtel choisis, et l&apos;e-mail
            auquel tu demandes d&apos;envoyer le lien. Ils servent à afficher, enregistrer et partager ton voyage. Base : l&apos;exécution du
            service.
          </>,
          <>
            <strong>Sécurité</strong> : ton adresse IP, gardée quelques minutes en mémoire pour limiter les abus (trop de demandes de
            connexion ou de voyages), et des journaux techniques d&apos;erreurs sans donnée de voyage. Base : notre intérêt légitime à
            protéger le service.
          </>,
          <>
            <strong>Mesure d&apos;audience</strong>, seulement si tu l&apos;acceptes : pages vues, clics, appareil, performances et un
            identifiant aléatoire, pour comprendre ce qui marche et améliorer l&apos;app. Si tu es connecté, PostHog reçoit aussi
            l&apos;identifiant interne de ton compte (jamais ton e-mail ni ton pseudo) pour relier tes visites ; il l&apos;oublie sur cet
            appareil quand tu te déconnectes. Base : ton consentement, que tu peux retirer à tout moment depuis « Gérer les cookies ».
          </>,
        ]}
      />
      <P>
        On ne vend pas tes données, on ne fait pas de publicité ciblée et on ne réserve rien à ta place : les billets et les chambres se
        réservent chez les transporteurs et les hôtels, selon leurs propres politiques.
      </P>

      <H2>Combien de temps on les garde ?</H2>
      <UL
        items={[
          `Ton compte : tant que tu l'utilises. Sans connexion pendant ${legalConfig.accountInactiveYears} ans, il est supprimé.`,
          `Tes voyages : tant que ton compte existe ou, sans compte, ${legalConfig.bundleRetentionYears} ans après leur dernière modification.`,
          `Ta session de connexion : ${legalConfig.sessionDays} jours au plus.`,
          `Ton choix sur les cookies : ${legalConfig.consentMonths} mois, puis on te redemande.`,
          "Les données de mesure d'audience : 13 mois au plus.",
        ]}
      />

      <H2>Qui y a accès ?</H2>
      <P>
        L&apos;équipe Bundle Events, et des prestataires techniques qui agissent uniquement sur nos instructions : hébergement du site
        (Vercel), hébergement de la base de données et de la connexion, envoi des e-mails (Brevo) et, si tu l&apos;acceptes, mesure
        d&apos;audience (PostHog et Google Analytics). Si l&apos;un d&apos;eux traite des données hors de l&apos;Union européenne, le
        transfert est encadré par le cadre de protection des données UE-États-Unis ou par les clauses contractuelles types de la
        Commission européenne.
      </P>

      <H2>Comment on les protège</H2>
      <P>
        Tout passe en HTTPS. La base de données n&apos;est jamais appelée depuis ton navigateur : seul notre serveur y accède. Ta session
        tient dans un cookie inaccessible aux scripts de la page, et le lien de connexion ne sert qu&apos;une fois.
      </P>

      <H2>Tes droits</H2>
      <P>
        Tu peux demander à accéder à tes données, les corriger, les supprimer, les récupérer dans un format lisible, limiter ou refuser leur
        usage, et retirer ton consentement. Écris à {mail} depuis l&apos;adresse de ton compte : on te répond sous un mois. Si tu
        estimes que tes droits ne sont pas respectés, tu peux saisir la CNIL (cnil.fr).
      </P>

      <H2>Cookies</H2>
      <P>
        Le détail des cookies et la façon de changer ton choix sont sur la page{" "}
        <Link href="/cookies" className="font-semibold underline hover:text-billet">
          Cookies
        </Link>
        .
      </P>
    </LegalPage>
  );
}
