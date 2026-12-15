# Sauvegarde et partage du bundle

[← Sommaire](../README.md)

Le voyage est déjà une URL permanente Supabase (`/{uuid}/reserver` ; l'ancien `/{uuid}/bundle` redirige). « Partager » = donner ce lien, avec l'e-mail en option.

## UI — `src/components/SaveBundleModal.tsx`

Popup « Partager mon voyage », ouverte par le bouton **« Partager mon voyage »** (`trip/ShareTripButton.tsx`) placé en haut de Ton voyage (à côté de « Modifier la recherche ») et en haut de Réserver (issue #267 ; il remplace l'ancien bouton flottant « Partager » en bas de Réserver). Elle ne s'ouvre plus toute seule : quelqu'un qui ouvre un lien partagé voit directement le voyage (ticket #141).
- **Lien copiable** (« Copier le lien ») + **Partager** (`navigator.share`, mobile) + **QR code** à la demande (« Afficher le QR code », dessiné dans le navigateur par `uqr`, chargé à la demande : le lien permet de modifier le voyage, il ne part donc chez aucun tiers, avec la consigne « Scanne-le avec l'appareil photo du téléphone… »).
- Le lien et le QR code encodent la même adresse publique : `{base}/{uuid}/reserver` (`tripShareLink`, `src/utils/share-link.ts`). `base` est `siteConfig.url` (`NEXT_PUBLIC_SITE_URL`) quand elle est configurée et n'est pas une adresse locale, sinon `window.location.origin` (`shareBaseUrl`). Avant l'issue #267, le lien venait toujours de `window.location.origin` : partagé depuis une preview Vercel protégée ou depuis `localhost`, le QR code scanné sur un autre téléphone ne s'ouvrait pas (« le QR code n'est plus valide »). L'e-mail utilise déjà `NEXT_PUBLIC_SITE_URL`.
- **Télécharger le PDF** (ticket #150) : au clic, le navigateur génère un PDF A4 du voyage affiché et le télécharge (`voyage-<événement>.pdf`), depuis Ton voyage comme depuis Réserver. `@react-pdf/renderer` n'est chargé qu'à ce moment-là. Pendant la génération le bouton affiche « Préparation… » ; en cas d'échec, une ligne sous les boutons, le lien et l'e-mail restent utilisables.
- Chaque action est mesurée dans PostHog avec l'étape (`step`) : ouverture, copie, partage natif, QR code affiché, PDF téléchargé, e-mail (voir [analytics.md](./analytics.md)).
- Champ **email** optionnel → `saveBundleEmail` → `/api/bundles/{uuid}/save`.
- `sent` (retourné par l'API) pilote un message honnête : « email envoyé » vs « email enregistré, utilisez le lien ci-dessus ».

## PDF — `src/utils/bundle-pdf.ts`

`buildBundlePdfModel(trip, booked, tripLink)` est une fonction pure, testée dans `src/__tests__/bundle-pdf.test.ts`. Elle lit le `TripSummary` déjà affiché sur Réserver (pas un second calcul serveur) et reprend les mêmes fonctions que l'écran : `tripBookingLinks` et `bookingLinkPrice` (partagées avec `BookView`), `getHotelBookingLink`, `bookingLinkVerb`, `walkingMinutes`, `getLegTiming` (avec « arriver avant » et « partir après »), `segmentColor` / `segmentLabel`, `formatTransferPlatforms`, `priceAmountLabel` / `priceCaption`, `trip.total`, `PREFERENCE_LABEL`.

Le document ([`src/components/pdf/BundlePdfDocument.tsx`](../../src/components/pdf/BundlePdfDocument.tsx)) reprend les cartes de la page des résultats, dans l'ordre : l'événement (nom, adresse, dates, départ, critère, total décomposé, mention « estimé » si un prix de transport n'est pas un prix du jour), l'hôtel (arrivée 14:00, départ 11:00, conditions, lien Booking.com) ou la note d'aller-retour dans la journée, l'aller et le retour (mêmes heures de porte à porte que sur Réserver ; modes, changements, CO2, prix, vendeur, « Réserver sur {vendeur} », conditions ; « Inclus » quand le billet aller-retour est sur la carte Aller), puis « Ton programme jour par jour » : chaque trajet nommé (les marches et l'accès en voiture sont regroupés ; métro, tram et bus urbain restent des étapes séparées, avec la note « tickets d'accès non inclus »), avec la voie de départ (« Voie 7 ») et les voies d'une correspondance quand la SNCF les donne, sans la barre de couleurs ni le compteur de réservations. Un trajet en train ou en avion dont les horaires du jour ne sont pas encore chargés porte « Horaires estimés » ; la voiture et le bus, sans horaires à attendre, ne l'ont jamais. La carte, le quiz, « Modifier » et l'enregistrement du compte n'y sont pas. Le texte utilise DejaVu Sans (`public/fonts/pdf/`, licence libre jointe), intégrée au PDF par `registerPdfFonts` au moment du clic : elle couvre le latin étendu (Łódź), le cyrillique, le grec, « → », « ≈ » et « CO₂ ». Les écritures asiatiques (coréen, japonais, chinois) n'y sont pas : une police CJK pèse plusieurs Mo. Les liens « Réserver » vont directement chez le vendeur. Le lecteur PDF de Chrome les ouvre dans le même onglet ; le bouton Précédent ramène au document.

## Backend — `/api/bundles/[uuid]/save`

`POST` : limite le débit (5 / 10 min par IP, 5 / h par adresse, 150 / jour sur tout le site, `BUNDLES_DAILY_EMAIL_LIMIT`), vérifie l'origine, valide l'email (regex), l'enregistre sur la ligne `bundles` si elle n'en a pas encore, envoie le récapitulatif construit depuis `data` (noms et adresses réduits par `plainLabel` à une ligne de 120 caractères sans adresse web, car quiconque a le lien peut modifier le voyage), retourne `{ ok, link, sent, failed }`.

## Envoi email — `src/lib/email.ts`

`sendBundleLinkEmail(to, bundleId, snapshot)` envoie le **récapitulatif du voyage** via **Brevo** en REST (sans SDK/npm) :

1. Si `BREVO_API_KEY` est défini → **Brevo** (`api.brevo.com/v3/smtp/email`). Gratuit 300/j, expéditeur unique vérifié **sans domaine** — chemin gratuit pour écrire à n'importe qui. Deliverabilité imparfaite depuis un `@gmail` (peut tomber en spam) → le lien copiable reste le canal fiable.
2. sinon → **stub** (log, `sent:false`, `failed:false`).

Un refus ou une panne Brevo est journalisé (`[email] Brevo refused …`, puis `[email] Trip recap for bundle … not sent`) et renvoie `failed:true`.

`EMAIL_FROM` parsé (`Nom <email>` ou email brut).

## Contenu — `src/utils/trip-recap-email.ts` (tickets #31, #49)

Fonctions pures, testées dans `src/__tests__/trip-recap-email.test.ts` :
- `buildTripRecap(snapshot, siteUrl, uuid)` : événement et adresse, dates (aller simple, aller-retour dans la journée ou séjour), aller et retour (départ → arrivée, horaires, durée, modes et changements, prix, liens « Réserver sur … »), hôtel (nuits, prix total et par nuit, lien Booking.com), total et la mention « estimé » si un prix n'est pas un prix du jour, lien « Voir mon voyage ». Mêmes règles que les écrans : `isSameDayTrip`, `stayNights`, `tripTotal`, `getBookingLinks`, `getHotelBookingLink`. Les liens internes (`/api/booking/*`) deviennent absolus.
- Horaires : le voyage enregistré ne garde pas les trains précis, donc l'e-mail calcule des **horaires indicatifs** avec `resolveTimedSegments` (heure d'arrivée souhaitée, heure de départ du retour) et le dit.
- Chaque trajet de l'e-mail affiche la durée entre son heure de départ et son heure d'arrivée (`spanMinutes`), attentes comprises : les heures et la durée concordent toujours. Ces heures sont l'estimation du voyage (« Horaires indicatifs »), pas les horaires SNCF du jour que la page affiche.
- `recapEmailHtml` / `recapEmailText` / `recapEmailSubject` : charte « Nuit de concert, billet rouge » (en-tête `#16153a` avec le logo, chargé depuis `siteConfig.emailLogoUrl` sur `https://bundleevent.me` pour qu'il s'affiche même quand l'e-mail part d'un serveur local ou d'une preview protégée, filet et bouton `#d23f24`), tutoiement, version texte envoyée en `textContent`. Tables + styles en ligne + hex pour Gmail, Outlook et Apple Mail, largeur fluide jusqu'à 600 px. Tout texte venant du voyage passe par `escapeHtml`. Aucun nom de fournisseur technique.

## Tester l'e-mail (TASK-03, #49)

1. **Rendu** : `npm run dev`, puis ouvrir `/api/dev/recap-email` (HTML) et `/api/dev/recap-email?format=text`. `?uuid=<uuid>` affiche un vrai voyage. Vérifier à 375 px et en largeur bureau (DevTools).
2. **Envoi réel** : sur une preview Vercel avec `BREVO_API_KEY` et `EMAIL_FROM`, créer un voyage, « Partager mon voyage » → saisir son adresse. Faire l'essai avec une adresse **Gmail** et une adresse **Outlook / Hotmail**.
3. **Délivrabilité** : noter si le message arrive en boîte de réception, en Promotions ou en spam. Dans Gmail, « Afficher l'original » doit montrer `SPF: PASS`, `DKIM: PASS` et `DMARC: PASS` ; sinon, authentifier le domaine d'envoi dans Brevo (enregistrements DNS) avant la mise en production.
4. **Rendu clients** : ouvrir le même message sur Gmail web, Gmail mobile, Outlook web et l'app mail du téléphone ; vérifier les boutons, les liens « Réserver sur … » et « Voir mon voyage ».
5. **Échec** : avec une clé Brevo invalide sur une preview, l'envoi doit afficher « L'e-mail n'est pas parti… » et « Réessayer l'envoi », et les logs Vercel la ligne `[email] Trip recap … not sent`.

### Activation Brevo
Compte → vérifier un expéditeur (code) → API key → `BREVO_API_KEY` + `EMAIL_FROM=<expéditeur vérifié>`. Les nouveaux comptes ont l'envoi transactionnel désactivé jusqu'à validation (profil + téléphone).

> ⚠️ **Vercel** : idéalement `EMAIL_FROM=Bundle Events <x@y.z>` (sans guillemets — l'UI Vercel les garde littéralement, contrairement à `dotenv` local). `parseFrom` est robuste : il retire les guillemets **et** extrait l'email même sans chevrons `< >` (une valeur `Bundle Events x@y.z` fonctionne aussi). L'expéditeur doit être un **sender vérifié** dans Brevo, sinon `400`.
