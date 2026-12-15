# Analytics (PostHog)

PostHog est chargé à la demande via `src/lib/consent.ts` (`import("posthog-js")`) et démarré depuis `src/instrumentation-client.ts`, **seulement si le visiteur a accepté la mesure d'audience** dans le bandeau cookies (voir [privacy-and-cookies.md](./privacy-and-cookies.md)) (voir [Vue d'ensemble](../architecture/overview.md#mesure-daudience)). Cette page liste les événements métier envoyés par l'application et décrit les dashboards qui les exploitent. Google Analytics 4 est aussi chargé, via Google Tag Manager et avec le même accord (`lib/gtm.ts`, voir [privacy-and-cookies.md](./privacy-and-cookies.md)) : il ne reçoit que sa collecte automatique, pas les événements ci-dessous.

Sans `POSTHOG_PROJECT_TOKEN` ou `POSTHOG_HOST`, ou sans accord du visiteur, `posthog-js` n'est pas téléchargé et les appels `captureEvent` / `captureException` (`src/lib/consent.ts`) sont ignorés. Comptes (`components/auth/`) : `signup_link_requested`, `signup_completed` (`remember`, ou `method: "google"` quand le pseudo est choisi après une première connexion Google), `google_auth_started` (`remember`, clic sur « Continuer avec Google »), `login_succeeded` (`remember`), `password_reset_requested`, `password_reset_completed`, `password_changed`, `profile_updated` — jamais l'e-mail ni le pseudo. Autres : `bundle_saved_to_account` (`trip/SaveToAccount.tsx`) quand un voyage est ajouté au compte depuis Réserver, `home_address_saved` et `home_address_deleted` (`HomeAddressModal.tsx`) quand l'adresse de domicile est enregistrée ou supprimée (sans l'adresse).

## Identification des utilisateurs

Un visiteur qui a accepté la mesure d'audience et qui est connecté est identifié dans PostHog par l'identifiant de son compte (UUID Supabase, `GET /api/auth/session` renvoie `user.id`). PostHog fusionne alors ses événements anonymes antérieurs dans la personne du compte (issue #185).

- **Quoi** : `posthog.identify(userId)`, sans aucune propriété de personne. Jamais l'e-mail, le pseudo, l'adresse de domicile ni le nom.
- **Où** : `identifyUser` et `resetUser` (`src/lib/consent.ts`). `src/hooks/useCurrentUser.ts` les appelle à chaque lecture de la session (chargement de la page, `refreshSession()` après connexion, inscription ou réinitialisation du mot de passe) : compte connecté → `identifyUser(user.id)`, session lue mais sans compte → `resetUser()`. Une session illisible (`available: false`, erreur réseau) ne change rien.
- **Consentement** : sans accord, `identifyUser` ne fait que retenir l'identifiant en mémoire (rien n'est envoyé ni stocké). Si le visiteur accepte ensuite, `startAnalytics` l'identifie juste après `posthog.init`, avant d'envoyer les événements en attente. Pendant le chargement de `posthog-js`, l'identification attend de la même façon.
- **Idempotent** : rappeler `identifyUser` avec le même identifiant ne fait rien, et une page rechargée dont PostHog porte déjà ce compte n'envoie pas de nouvel `$identify`. Si PostHog porte un **autre** compte (deux comptes sur le même navigateur), `reset()` passe avant `identify`, pour ne pas fusionner les deux personnes.
- **Déconnexion** : les formulaires « Me déconnecter » (`layout/AccountMenu.tsx`, `auth/AccountView.tsx`) appellent `resetUser()` avant d'envoyer `POST /api/auth/logout`, donc `posthog.reset()` : nouvel identifiant anonyme, nouvelle session. Une déconnexion faite ailleurs (autre onglet, session expirée) est rattrapée au chargement suivant : la session ne renvoie plus de compte et PostHog, encore identifié, est remis à zéro. Un visiteur anonyme n'est jamais remis à zéro (pas de session coupée à chaque page). `resetUser()` annule aussi une identification en attente.
- **Retrait de l'accord** : `stopAnalytics` appelle `reset()` **puis** `opt_out_capturing()` (`reset()` efface l'opt-out enregistré par PostHog). Avec `opt_out_persistence_by_default: true`, l'opt-out coupe aussi le stockage de PostHog et annule son écriture différée (sinon `ph_…_posthog` revenait 250 ms plus tard). Le nettoyage des clés `ph_*` / `__ph*` garde `__ph_opt_in_out_<token>` : c'est l'enregistrement du refus, sans lui le SDK reprend la collecte automatique (pages vues, clics, exceptions) jusqu'au rechargement. Les cookies `ph_*` sont aussi effacés sur le domaine parent, les clés `ph_*` de `sessionStorage` (identifiants de fenêtre et de session de l'onglet) aussi, les clics de heatmap en attente sont jetés et l'enregistreur du replay est arrêté (`sessionRecording.startIfEnabledOrStop()` une fois en opt-out ; `opt_in_capturing()` le relance). Le compte reste en mémoire : si le visiteur accepte de nouveau, il est réidentifié (les clics de heatmap notés pendant le refus sont jetés avant `opt_in_capturing()`). Au nouvel accord sur une page suivante, `startAnalytics` efface `__ph_opt_in_out_<token>` avant `init` (sinon PostHog démarrerait en opt-out pour toujours : `be-consent` fait foi), et rappelle `opt_in_capturing({ captureEventName: false })` après `init` si le refus est encore là (localStorage indisponible ; la première page vue, différée par `init`, part alors à l'opt-in). `applyIdentity` ne fait rien tant que PostHog est en opt-out, car `reset()` effacerait le refus partagé entre onglets (accord retiré dans un autre onglet).
- **Données personnelles dans l'interface** : le bouton et l'en-tête du menu du compte (`layout/AccountMenu.tsx`), qui affichent le pseudo ou l'e-mail, portent la classe `ph-no-capture`, comme tout ce qui peut montrer une adresse de domicile (champ départ et ses suggestions, « Depuis … » de Mes voyages et de Réserver, titre de Ton voyage, adresse dans Mon compte) : ni l'autocapture ni le replay ne les lisent. `before_send` (`redactEventUrls`, `utils/redact.ts`) masque `jeton` et `email` dans les chaînes de premier niveau des propriétés de l'événement **et** des propriétés de personne (`$set`, `$set_once`) : `$identify` envoie `$initial_current_url` en `$set_once`, et `$session_entry_url` peut porter l'adresse d'un lien d'inscription. Les adresses que `before_send` ne voit pas (clés de page de `$heatmap_data`, URL du replay) sont masquées par le SDK : `mask_personal_data_properties: true` avec `custom_personal_data_properties: ["jeton", "email"]` (masque aussi les identifiants de clic publicitaire comme `gclid` ou `fbclid`, pas les `utm_*`).
- **Limites connues** : une déconnexion envoyée avant la fin du chargement de `posthog-js`, ou une session expirée, laisse PostHog identifié jusqu'à la lecture de la session sur la page suivante : la première page vue de cette page peut encore être rattachée au compte (même navigateur). Si Supabase est en panne, `getCurrentUser()` renvoie `null` avec `available: true` : le visiteur est alors remis à zéro (nouvelle session PostHog), sans perte de données. Un retrait d'accord dans un onglet coupe la collecte des autres onglets déjà ouverts (le refus est relu à chaque événement), mais leur stockage PostHog reste actif jusqu'à leur rechargement : une écriture différée peut y recréer `ph_…_posthog`.

Tant que la personne n'a pas été identifiée, les visiteurs restent comptés par navigateur (`$session_id`, identifiant aléatoire `ph_…_posthog`). Les personnes identifiées se comptent dans PostHog avec le filtre « Identified » (`is_identified = true`).

## Événements

Les événements automatiques du SDK sont décrits plus bas. Les événements ci-dessous sont envoyés explicitement.

### Recherche (page d'accueil)

| Événement | Fichier | Propriétés |
|---|---|---|
| `departure_selected` | `HomeClient.tsx` (accueil), `useDepartureSearch.ts` | `source` (`search`, `geolocation`, `geolocation_auto`, `home_address` : option « Domicile », `home_address_auto` : départ rempli avec l'adresse du compte) |
| `venue_selected` | `HomeClient.tsx` (accueil), `useVenueSearch.ts` | `source` (`search` : champ de recherche, `manual` : adresse saisie après « Saisis son adresse », `home_ideas` : carte « Des idées de sortie », `events_page` : carte de la page `/evenements`), `venue_provider` (`ticketmaster`, `mapbox`, `osm`, `address` : adresse choisie dans le champ événement, `opendata`), `city`, `has_date`, `category` (seulement pour `home_ideas` : filtre de catégorie actif au moment du clic, id comme `concert`, ou `Tout`) |
| `venue_search` | `HomeClient.tsx` (accueil), `useVenueSearch.ts` | `query_length` (nombre de caractères tapés, sans espaces autour), `results_count` (suggestions affichées à la fin de la recherche), `had_error` (`true` si la requête `/api/events/search` a échoué), `duration_ms` (de l'envoi des requêtes à la dernière réponse), `manual` (`true` en mode « Saisis son adresse »), `field_focused` (`false` si le champ n'avait plus le focus à la réponse). Voir ci-dessous. |
| `venue_suggestions_shown` | `HomeClient.tsx` (accueil), `views/HomeView.tsx` (`SearchField`, champ `#venue`) | `results_count`, `manual`. Voir ci-dessous. |
| `event_ideas_filtered` | `views/HomeView.tsx` | `city` (ville choisie, ou `Toutes`), `category` (id de la catégorie, ou `Tout`), `date` (période « Quand » : `all`, `today`, `weekend`, `week`, `month` ou `day`) |
| `dates_selected` | `HomeClient.tsx` (accueil), `BundleBuilder.tsx` | `round_trip`, `same_day`, `nights` (nuits entre l'aller et le retour, 0 en aller simple ou dans la journée), `has_arrive_by`, `has_leave_after`. Envoyé seulement si les dates changent. |
| `bundle_composed` | `HomeClient.tsx` (accueil), `useBundlePersistence.ts` | `round_trip`, `same_day`, `hotel_nights`, `city`, `venue_provider`, `outbound_mode`, `return_mode`, `preference`, `estimated_total_eur` (arrondi, `null` si inconnu) |

`venue_provider` est déduit du préfixe de l'identifiant posé par `src/adapters/events` (`src/utils/analytics.ts`).

#### Recherche d'événement sans sélection (issue #193)

`venue_selected` confirme un choix, mais son absence ne dit pas pourquoi. `venue_search` et `venue_suggestions_shown` (`src/utils/venue-search-analytics.ts`, hook `src/hooks/useSuggestionsShown.ts`) permettent de distinguer, dans une session :

| Cas | Signal |
|---|---|
| 0 résultat | `venue_search` avec `results_count` = 0 (aucune suggestion, ni événement ni adresse) |
| API en erreur | `venue_search` avec `had_error` = `true` |
| Réponse reçue après la sortie du champ | `venue_search` avec `field_focused` = `false` |
| Suggestions affichées sans sélection | `venue_suggestions_shown` sans `venue_selected` ensuite |
| Sortie de la page (ou nouvelle frappe) avant la réponse | aucun `venue_search` : la recherche est annulée |

Règles d'envoi :

- `venue_search` part une fois par recherche, quand toutes ses requêtes (événements et adresses) ont répondu. Les frappes ne déclenchent rien : la recherche part après le délai de saisie (150 ms). Une recherche annulée (nouvelle frappe, changement de mode, choix d'une suggestion, sortie de la page) n'envoie rien, même si sa réponse arrive ensuite. Une recherche servie entièrement par le cache de session (`cachedEventSearch`, `cachedAddressSearch`) n'envoie rien non plus.
- `had_error` ne voit que l'échec de la requête du navigateur. La recherche d'adresse (`searchLocation`) absorbe ses pannes et renvoie une liste vide. Une panne d'un fournisseur (Ticketmaster, OpenAgenda...) absorbée par `/api/events/search` retire seulement ses résultats : `had_error` reste `false`, et `results_count` compte ce que les autres sources (et la recherche d'adresse) ont renvoyé.
- `venue_suggestions_shown` part quand la liste de suggestions reste visible 300 ms (champ actif, chargement terminé, au moins une suggestion), une fois par jeu de suggestions : un nouveau rendu, une fermeture puis réouverture avec les mêmes suggestions ou un résultat partiel remplacé avant 300 ms ne le renvoient pas. Il part aussi tout de suite, pour les suggestions à l'écran (même pendant le chargement), au choix d'une suggestion (juste avant `venue_selected`), à la sortie du champ, sur Échap ou au clic sur le lien de changement de mode (« Saisis son adresse », « Revenir à la recherche d'événement »). Quand la liste se vide (choix, effacement, changement de mode, moins de 2 caractères), le même jeu peut être renvoyé à la recherche suivante. Un résultat partiel qui reste affiché plus de 300 ms (événements reçus bien avant les adresses) compte comme un jeu à part : une recherche peut donc donner deux `venue_suggestions_shown`, dont le `results_count` diffère de celui de `venue_search`.
- RGPD : le texte tapé n'est jamais envoyé, seulement sa longueur. Les identifiants des suggestions servent à comparer les jeux de résultats dans le navigateur et ne sont pas envoyés.

### Voyage

| Événement | Fichier | Propriétés |
|---|---|---|
| `preference_selected` | `BundleBuilder.tsx` | `preference` (`fast`, `cheap`, `green`) |
| `travel_option_selected` | `useRouteOptions.ts` | `direction` (`outbound`, `return`), `transport_mode` |
| `transport_filter_changed` | `trip/OptionList.tsx` | `direction` (`outbound`, `return`), `modes` (modes cochés, ou `["all"]`), `results` (trajets affichés) |
| `hotel_selected` | `useHotelSearch.ts` | `has_price`, `has_rating` |
| `hotel_opt_in` | `useHotelSearch.ts` | `enabled` (ajout ou retrait de l'hôtel sur un aller-retour dans la journée) |
| `hotel_availability_opened` | `trip/HotelPicker.tsx` | `provider` (`Booking.com`) |

### Réservation

| Événement | Fichier | Propriétés |
|---|---|---|
| `transport_booking_opened` | `views/BookView.tsx` | `booking_type` (`round_trip`, `one_way`), `direction`, `provider`, `transport_mode` |
| `hotel_booking_opened` | `views/BookView.tsx` | `provider` |
| `book_step_opened` | `useBundlePersistence.ts` | `round_trip`, `with_hotel`. `with_hotel` : un hôtel est choisi. Envoyé au clic sur « Réserver » dans Ton voyage (carte du total ou barre mobile), à chaque passage de Ton voyage à Réserver. Pas envoyé à l'ouverture directe d'un lien `/{uuid}/reserver` (issue #260). |
| `booking_marked` | `BundleBuilder.tsx` | `item` (`outbound`, `hotel`, `return`), `booked` |
| `bundle_fully_booked` | `views/BookView.tsx` | `items` (réservations à cocher : aller, retour d'un aller-retour, même quand il est « Inclus » dans l'A/R, hôtel s'il y en a un), `round_trip`, `with_hotel` (un hôtel est choisi). Envoyé quand le dernier « J'ai réservé » est coché, ou quand « Retirer l'hôtel » laisse uniquement des trajets déjà cochés (« Tout est réservé, bon concert ! »). Rien n'est envoyé tant que le retour ou l'hôtel manquent parce qu'ils chargent encore. Décocher puis recocher le renvoie (issue #260). |

### Partage et sauvegarde

| Événement | Fichier | Propriétés |
|---|---|---|
| `bundle_share_opened` | `BundleBuilder.tsx` | `step` (`trip` : Ton voyage, `book` : Réserver). Envoyé au clic sur « Partager mon voyage » (issue #267). |
| `bundle_link_copied` | `SaveBundleModal.tsx` | `step` |
| `bundle_shared` | `SaveBundleModal.tsx` | `step`. Partage natif du téléphone (`navigator.share`) réussi. |
| `bundle_qr_shown` | `SaveBundleModal.tsx` | `step`. Envoyé quand « Afficher le QR code » ouvre le QR code (pas quand on le masque). |
| `bundle_pdf_downloaded` | `SaveBundleModal.tsx` | `step`. Envoyé quand le PDF du voyage est généré et téléchargé. |
| `bundle_email_saved` | `SaveBundleModal.tsx` | `email_sent`, `step` |
| `feedback_quiz_opened` | `feedback/quiz.ts` | `source` (`floating_button` : bouton flottant « Ton avis », `end_popup` : fenêtre de fin de parcours sur Réserver) |
| `bundle_opened` | `useBundlePersistence.ts` | `step`, `round_trip`. Envoyé quand un bundle est chargé depuis Supabase (lien partagé, rechargement sans cache local). |

Côté serveur, `src/lib/posthog-logs.ts` envoie des **logs** OpenTelemetry (pas des événements) pour la création d'un bundle et la demande d'email.

## Collecte automatique du SDK

Configurée dans `posthog.init` (`startAnalytics`, `src/lib/consent.ts`), appelé depuis `src/instrumentation-client.ts` :

- pages vues et pages quittées, autocapture des clics, exceptions ;
- heatmaps (`capture_heatmaps`), dead clicks (`capture_dead_clicks`) ;
- web vitals et timings réseau (`capture_performance`).

### Signaux de friction

| Événement | Déclencheur | Insight |
|---|---|---|
| `$rageclick` | Plusieurs clics rapides au même endroit (autocapture) | Frustration |
| `$dead_click` | Clic sans effet visible : pas de changement de page, de DOM ni de défilement peu après (`capture_dead_clicks`) | Frustration |
| `$exception` | Erreur JavaScript non attrapée (`capture_exceptions`), ou envoyée par `captureException` (`src/lib/consent.ts`) | Erreurs JavaScript |

Le replay de session s'active dans les réglages du projet PostHog (Settings, Session replay), pas dans le code.

### Reverse proxy `/ingest`

Le SDK envoie ses requêtes à `/ingest` sur le domaine du site, et `next.config.ts` les réécrit vers `POSTHOG_HOST` (et vers l'hôte `-assets` pour `/ingest/static` et `/ingest/array`). Les bloqueurs de publicité ne voient donc pas `posthog.com`, ce qui évite de perdre une partie du trafic. `src/proxy.ts` retire `cookie`, `authorization` et `referer` de ces requêtes : le cookie de session et les jetons d'inscription ne partent pas chez PostHog. `skipTrailingSlashRedirect` est activé car l'API PostHog utilise des slashs finaux.

## Dashboards PostHog

Les deux dashboards sont épinglés dans le projet. Tous les insights excluent `localhost` et les IP locales (filtre `$host`). Les définitions complètes ont été créées via l'API PostHog.

### « Bundle Events : Trafic »

D'où viennent les visiteurs.

| Insight | Définition |
|---|---|
| Visiteurs et sessions par jour | `$pageview` : visiteurs uniques et sessions uniques |
| Canaux d'acquisition | Sessions ventilées par `$channel_type` (Direct, Organic Social, Referral, Email, Search...) |
| Sites référents | Visiteurs ventilés par `$referring_domain` |
| Campagnes UTM | Sessions ventilées par `$entry_utm_source` |
| Pays des visiteurs | Carte, `$geoip_country_code` |
| Villes des visiteurs | `$geoip_city_name` |
| Appareils | `$device_type` |
| Navigateurs | `$browser` |
| Pages d'entrée | Sessions ventilées par `$entry_pathname` |
| Durée moyenne de session | Moyenne de `$session_duration` |
| Nouveaux et récurrents | Lifecycle hebdomadaire sur `$pageview` |

Pour suivre une campagne, ajouter `?utm_source=<réseau>&utm_campaign=<nom>` aux liens partagés (LinkedIn, TikTok, emails).

### « Bundle Events : Comportement »

Ce que font les visiteurs sur le site.

| Insight | Définition |
|---|---|
| Parcours de réservation | Funnel sur 7 jours, 4 étapes (issue #260) : voir ci-dessous |
| Conversion par source | Funnel `$pageview` sur `/` puis `bundle_composed`, ventilé par `$referring_domain` |
| Bundles composés | `bundle_composed` par jour, ventilé par `round_trip` |
| Événements choisis par ville | `venue_selected` ventilé par `city` |
| Origine du choix d'événement | `venue_selected` ventilé par `source` |
| Recherches d'événement sans sélection | **À créer** (issue #193) : tendance `venue_search` par jour, ventilée par `had_error`, avec une série filtrée sur `results_count` = 0 et une sur `field_focused` = `false` ; funnel `venue_suggestions_shown` puis `venue_selected` filtré sur `source` = `search` ou `manual` (même session) pour le taux de suggestions affichées sans sélection |
| Préférences de voyage | `preference_selected` ventilé par `preference` |
| Clics de réservation transport | `transport_booking_opened` ventilé par `transport_mode` |
| Clics de réservation par fournisseur | `transport_booking_opened` et `hotel_booking_opened` ventilés par `provider` |
| Partage et sauvegarde | `bundle_link_copied`, `bundle_shared`, `bundle_email_saved` par semaine. À ajouter : `bundle_share_opened` et `bundle_qr_shown` (issue #267) |
| Rétention des créateurs de bundle | Rétention hebdomadaire : premier `bundle_composed`, puis retour (`$pageview`) |
| Chemins de navigation | Paths sur `$pageview`, identifiants de bundle regroupés sous `/:bundle` |
| Frustration | `$rageclick` et `$dead_click` ventilés par `$pathname` |
| Erreurs JavaScript | `$exception` par jour |
| Web vitals (p75) | LCP et INP, 75e percentile de `$web_vitals` |

#### Parcours de réservation (issue #260)

| Étape | Événement | Déclencheur |
|---|---|---|
| 1. Page accueil | `$pageview` avec `$pathname` = `/` | Chargement de l'accueil (automatique) |
| 2. Page comparatif | `bundle_composed` | Clic sur « Voir mon voyage » : le bundle est créé et on arrive sur Ton voyage |
| 3. Page Bundle | `book_step_opened` | Clic sur « Réserver » dans Ton voyage |
| 4. Bundle complété | `bundle_fully_booked` | Clic sur le dernier « J'ai réservé » (ou « Retirer l'hôtel » quand les trajets sont déjà cochés) |

Fenêtre de 7 jours : on coche souvent « J'ai réservé » après avoir payé chez le vendeur, parfois le lendemain depuis « Mes voyages ». Les étapes 3 et 4 restent à 0 tant que la version qui envoie leurs événements n'est pas en production.

Les étapes qui précèdent « Voir mon voyage » ont chacune un déclencheur, donné par `source` :

| Événement | Clic | Saisie manuelle | Préremplissage |
|---|---|---|---|
| `venue_selected` | `search` (suggestion), `home_ideas` (carte « Des idées de sortie »), `events_page` (carte de `/evenements`) | `manual` : mode « Saisis son adresse », puis choix d'une adresse proposée | aucun |
| `departure_selected` | `search` (suggestion), `geolocation` (« Utiliser ma position »), `home_address` (« Domicile ») | aucun : le départ vient toujours d'une suggestion | `geolocation_auto` (position déjà autorisée), `home_address_auto` (adresse du compte) |

Un funnel PostHog est ordonné : une étape ne compte que si son événement arrive **après** celui de l'étape précédente. L'ancienne version (`$pageview` /, `venue_selected`, `departure_selected`, `bundle_composed`, `transport_booking_opened`) perdait à « Départ choisi » tous ceux qui avaient choisi le départ **avant** l'événement, alors que la barre de recherche commence par le départ et que la géolocalisation ou l'adresse du compte le remplit dès l'ouverture : sur les 90 jours précédant le 11 décembre 2026, 16 des 33 personnes qui avaient composé un bundle n'y apparaissaient pas. Pour suivre le choix de l'événement et du départ, regarder `venue_selected` et `departure_selected` séparément (insights « Origine du choix d'événement »...), pas dans ce funnel.

Les propriétés ajoutées par l'issue #185 (`city`, `source`, `venue_provider`...) n'apparaissent qu'après le déploiement : les données plus anciennes tombent dans la valeur vide.
