# Confidentialité & cookies

[← Sommaire](../README.md)

## Bandeau cookies

`components/CookieBanner.tsx`, monté dans `app/layout.tsx`, s'affiche tant qu'aucun choix valide n'est enregistré. « Tout refuser » et « Tout accepter » ont le même style (bouton `dark`) : refuser est aussi simple qu'accepter. « Personnaliser » ouvre un `Sheet` avec les cookies nécessaires (toujours actifs) et la mesure d'audience (case à cocher). Le bouton « Gérer les cookies » (`ManageCookiesButton`, pied de page commun `layout/Footer.tsx` sur toutes les pages et page `/cookies`) rouvre ce `Sheet` à tout moment via l'événement `be:open-consent`.

Le choix est stocké dans le cookie `be-consent` (`v2.<granted|denied>.<timestamp>`, `utils/consent.ts`), valable 6 mois : passé ce délai, ou si la version change, le bandeau revient. La version 2 (ajout de Google Analytics) redemande leur choix à ceux qui avaient répondu avant.

## PostHog et Google Analytics seulement avec accord

`src/instrumentation-client.ts` n'initialise PostHog que si `be-consent` vaut `granted` (`startAnalytics`, `lib/consent.ts`). Accepter plus tard initialise PostHog sans recharger. Retirer son accord appelle `reset()` puis `opt_out_capturing()` (dans cet ordre, car `reset()` efface l'opt-out), ce qui coupe aussi le stockage de PostHog (`opt_out_persistence_by_default`), puis efface les cookies (domaine et domaine parent) et clés `localStorage` `ph_*` / `__ph*`, sauf `__ph_opt_in_out_<token>`, l'enregistrement du refus que le SDK relit à chaque événement. Un visiteur connecté et consentant est identifié par l'identifiant interne de son compte, sans e-mail ni pseudo, et `reset()` est appelé à la déconnexion : voir [Identification des utilisateurs](./analytics.md#identification-des-utilisateurs). `/confidentialite`, `/cookies` et la case « Mesure d'audience » du bandeau le mentionnent. Tant que PostHog n'est pas initialisé, les `posthog.capture` du code sont ignorés. Vercel Web Analytics ne dépose pas de cookie et reste actif.

Google Tag Manager (conteneur `GTM_ID`, qui charge GA4) suit le même accord : `startAnalytics` appelle `startGtm` (`lib/gtm.ts`), qui pose le mode consentement de Google (`analytics_storage` accordé, stockage et signaux publicitaires refusés) puis injecte `gtm.js`. Rien n'est chargé avant l'accord. GTM n'est pas chargé non plus quand l'URL ou le référent contient `jeton=` ou `email=` (liens de connexion), car GA4 lit l'URL complète. Retirer son accord (`stopGtm`) passe `analytics_storage` à refusé et efface les cookies `_ga`, `_ga_*`, `_gid`, `_gat`, aussi sur le domaine parent où Google les dépose. Les changements de page côté client sont comptés par la mesure améliorée de GA4 (historique du navigateur), activée par défaut.

### Réglages côté Google (hors code)

Le conteneur GTM `GTM-T3F7P5RF` sert lui-même de balise Google, avec la propriété GA4 « Bundle Events » (ID de mesure `G-86G1G5QZ2X`, flux web `https://bundleevent.me`) pour destination. Il n'y a pas de balise GA4 séparée dans l'espace de travail GTM : les réglages se font dans GA4, sous Administration > Flux de données > le flux web > « Configurer les paramètres de la balise ». Un réglage de la balise ne passe en ligne qu'après la publication d'une nouvelle version du conteneur dans GTM (Envoyer > Publier). Le masquage des données, réglé côté GA4, s'applique sans republier.

- Durée des cookies `_ga` : 13 mois (« Remplacer les paramètres des cookies »), au lieu des 2 ans par défaut de Google.
- Données fournies par l'utilisateur (e-mail, téléphone, adresse lus dans les formulaires) : désactivées.
- Masquage des données : e-mails, et paramètres d'URL `jeton` et `email`, en plus du garde-fou de `lib/gtm.ts`.
- Signaux Google : désactivés. Conservation des données d'événement : 2 mois (la valeur suivante, 14 mois, dépasse les 13 mois annoncés).
- Ne lier aucun compte Google Ads : les pages légales annoncent une mesure sans publicité.

Pour vérifier ce qui est en ligne, lire `https://www.googletagmanager.com/gtm.js?id=GTM-T3F7P5RF` : la version publiée et les réglages de la balise y figurent (`gaCookieExpiration`, `redactQueryParams`, `isEnabled` de `__ogt_1p_data_v2`). La conservation des données n'y apparaît pas : elle se contrôle dans GA4 (Collecte et modification des données > Conservation des données).

## Pages

- `/confidentialite` (`app/confidentialite/page.tsx`) : responsable, données et finalités, bases légales, durées, destinataires, sécurité, droits, CNIL.
- `/cookies` (`app/cookies/page.tsx`) : tableau des cookies (`be-session`, `be-google`, `be-consent`, `ph_…_posthog`, `_ga`, `_ga_…`) et bouton « Gérer les cookies ».

Les deux utilisent `components/layout/LegalPage.tsx` (en-tête, date de mise à jour, contact). Les valeurs affichées (contact, durées, date) viennent de `config/legal.ts` : changer une durée ou l'adresse de contact se fait là, en mettant `updatedAt` à jour. L'adresse vient de `NEXT_PUBLIC_CONTACT_EMAIL`, `contact@bundleevent.me` par défaut.

Les sous-traitants sont nommés par catégorie quand leur nom n'apporte rien à l'utilisateur (hébergement de la base de données et de la connexion) ; ceux qui déposent un cookie ou envoient les e-mails sont nommés.

## À faire hors code

- Créer la boîte (ou la redirection) `contact@bundleevent.me` chez Namecheap, sinon changer `NEXT_PUBLIC_CONTACT_EMAIL`.
- Les durées annoncées (compte inactif 3 ans, voyages sans compte 3 ans) n'ont pas encore de purge automatique : à mettre en place (tâche planifiée) ou à faire à la main.
- Vérifier la région PostHog (UE ou US) et ajuster la mention des transferts si besoin.
- PostHog garde une personne par compte identifié (`distinct_id` = UUID du compte) tant qu'elle n'est pas supprimée : à une demande d'effacement ou à la purge d'un compte inactif, supprimer aussi cette personne dans PostHog (Persons, recherche par UUID, « Delete person » avec ses événements). Régler la conservation des données du projet PostHog sur les 13 mois annoncés.
