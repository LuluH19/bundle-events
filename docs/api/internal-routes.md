# API — Routes internes

[← Sommaire](../README.md)

Route Handlers Next.js sous `src/app/api/**` (exportent `GET`/`POST`/`PATCH`).

## Bundles (Supabase)

- **`api/bundles/route.ts`** — `POST`. Crée un bundle. Body `{ data: BundleSnapshot }` → insert Supabase → `{ uuid }` (201). Limites (`config/bundles.ts`) : 20 créations par IP et par 10 min (en mémoire, par instance) puis 429 ; total journalier `BUNDLES_DAILY_CREATE_LIMIT` (5000 par défaut, compté dans `api_usage` sous `bundles-create`) puis 429.
- **Validation de `data` (POST et PATCH)** — `utils/bundle-validation.ts` (`validateBundleData`). Clés de premier niveau limitées aux champs connus de `BundleSnapshot` (toutes optionnelles), types vérifiés. `departure`, `venue` et `booked` sont stricts (aucune clé en plus) ; un lieu accepte `id`, `name`, `coords`, `type`, `address`, `iataCode`, `sncfId`, et les dates d’événement `startDate` / `endDate` (≤ 40 caractères). Les options de trajet et l'hôtel, construits par nos API, ont leurs champs connus vérifiés et peuvent porter des clés en plus, bornées. Bornes : chaînes ≤ 2000 caractères (dates et horaires ≤ 40), ≤ 100 segments par trajet, ≤ 50 000 points par segment, profondeur ≤ 12. Échec → 400 sans écriture. Corps > 2 Mo → 413 (`utils/request-body.ts`). La limite n'est pas de 64 Ko : les options gardent leur géométrie complète (OSRM `overview=full`), un trajet voiture Paris-Marseille pèse déjà ~260 Ko. Tout nouveau champ de `BundleSnapshot` doit être ajouté au validateur, sinon l'autosave renvoie 400.
- **`api/bundles/[uuid]/route.ts`** — `GET` (récupère `uuid,data,created_at,updated_at` ; l'email n'est **jamais** renvoyé, la route étant lisible par quiconque a le lien) et `PATCH` (met à jour `data`, même validation et même limite de taille que `POST`, sans limite de débit : modifier via le lien est voulu). 404 si l'uuid est mal formé ou si aucune ligne ne correspond.
- **`api/bundles/[uuid]/save/route.ts`** — `POST`. Body `{ email }` (chaîne ≤ 254 caractères, validée par regex). Enregistre l'email, envoie le récapitulatif du voyage (`sendBundleLinkEmail`, données lues sur la ligne `bundles`), retourne `{ ok, link, sent, failed }`. `failed: true` = Brevo a refusé ou n'a pas répondu (journalisé côté serveur) : la modale propose de réessayer. 404 si l'uuid est mal formé ou inconnu. 429 au-delà de 5 envois / 10 min par IP ou 5 / h par adresse (`lib/rate-limit.ts`), pour qu'on ne puisse pas s'en servir pour bombarder une adresse.
- Les trois routes renvoient `{ error: "Database error" }` (500) sur erreur Supabase ; le détail part dans les logs serveur, pas au client.

## Compte

- **`api/me/bundles/route.ts`** — `GET`. 401 si non connecté. Sinon renvoie `{ bundles: BundleSummary[] }` (`uuid,data,created_at,updated_at`) : bundles dont `user_id` = utilisateur **ou** `email` = email du compte, triés par `updated_at` desc (max 100).
- **`api/auth/signup/route.ts`** — `POST` `{ email }` (1 Ko max). Origine vérifiée (403), limites par IP, par adresse et par jour (429 `too_many`). `generateLink({ type: "magiclink" })` puis e-mail `signup` (lien `/inscription/finaliser?jeton=…&email=…`) ou `exists` si le compte a déjà un mot de passe. Toujours `{ ok: true }` (502 `failed` / `email_failed` si le fournisseur ou l'envoi échoue).
- **`api/auth/signup/complete/route.ts`** — `POST` `{ jeton, email, pseudo, password, remember }`. Vérifie pseudo (400 `invalid_pseudo`) et mot de passe (400 `weak_password`) avant de consommer le lien, `verifyOtp({ type: "email" })` (400 `link`), enregistre mot de passe + pseudo + `password_set`, pose la session (30 jours ou session navigateur selon `remember`).
- **`api/auth/login/route.ts`** — `POST` `{ email, password, remember }`. `signInWithPassword` ; 401 `invalid_credentials` pour toute erreur d'identifiants ; 10 / 10 min par IP, 5 / 15 min par adresse.
- **`api/auth/password/forgot/route.ts`** — `POST` `{ email }`. `generateLink({ type: "recovery" })` puis e-mail `reset` (lien `/connexion/nouveau-mot-de-passe?jeton=…`). Toujours `{ ok: true }`, que l'adresse ait un compte ou non.
- **`api/auth/password/reset/route.ts`** — `POST` `{ jeton, password, remember }`. Mot de passe vérifié avant le lien, `verifyOtp({ type: "recovery" })` (400 `link`), nouveau mot de passe enregistré, session posée.
- **`api/auth/session/route.ts`** — `GET`. `{ available, user: { email, pseudo, home, hasPassword } | null }` (`home` : adresse de domicile ou `null`), `no-store`.
- **`api/me/profile/route.ts`** — `PATCH` `{ pseudo }`. Origine vérifiée, session requise (401), 10 / 10 min par compte, pseudo invalide → 400 `invalid_pseudo`. → `{ pseudo }`.
- **`api/me/password/route.ts`** — `POST` `{ current, password }`. Origine vérifiée, session requise, mot de passe actuel vérifié par une connexion jetable si le compte en a un (400 `wrong_password`), nouveau mot de passe conforme (400 `weak_password`).
- **`api/me/home/route.ts`** — `PUT` `{ label, address, coords }` / `DELETE`. Origine vérifiée (403), session requise (401), 10 modifications / 10 min par compte (429), corps de 1 Ko max (413), adresse invalide → `invalid_home` (400). Enregistre l'adresse de domicile dans `user_metadata.home` → `{ home }`. `{ error: "failed" }` (500) si le fournisseur refuse.
- **`api/auth/logout/route.ts`** — `POST` (formulaire du menu compte). Origine vérifiée (403 sinon). Ferme la session, efface `be-remember` puis redirige (303) vers `/`.
- **`api/me/bundles/[uuid]/route.ts`** — `GET` : `{ saved, claimable }` pour le compte connecté (401 sans session, 404 voyage inconnu). `POST` : ajoute un voyage **sans compte** au compte connecté (origine vérifiée 403, 30 / 10 min par compte 429, 409 `owned` s'il appartient déjà à un autre compte, 200 s'il est déjà au sien).
- **`api/me/bundles/route.ts`** — `GET`. 401 sans session. Voyages du compte (par `user_id` puis par e-mail, fusionnés, 100 max) → `{ bundles }`. `{ error: "Database error" }` (500) en cas d'erreur.

Détails : [../features/account.md](../features/account.md).

## Recherche

Toutes ces routes, sauf les cars, passent par le [cache partagé](../architecture/api-cache.md) (en-tête `X-Cache`).

- **`api/hotels/search/route.ts`** — `GET`. Query `lat,lng,radius(=10, plafonné à 50),checkin,checkout` (`lat`/`lng` numériques dans les bornes, dates `YYYY-MM-DD`, sinon 400). → **LiteAPI** (tri `pricePerNight` asc., hôtels sans prix à la fin, cache 1 h), puis repli : hôtels déjà vus autour de la salle (sans prix), puis **Overpass** (OSM, 5 km), puis `[]`. En-tête `X-Data-Source: liteapi | liteapi-venue | overpass | none`.
- **`api/events/search/route.ts`** — `GET`. Query `q` (recherche libre ; si `q` est une ville, ses concerts, festivals, spectacles et matchs à venir passent en tête, avant les résultats plein texte) ou `cities=Paris,Lyon,…` (idées de sortie : événements à venir filtrés sur `eventsConfig.ideaKeywords`, ou sur les mots-clés de `category` si elle est donnée (`concert`, `festival`, `spectacle`, `sport`, `caritatif`, `politique`, `expo` ; voir `EVENT_CATEGORIES`), situés dans ces villes, alternés ville par ville, `eventsConfig.ideasLimit` au plus, sans lieux Mapbox/OSM). Dans les deux cas, la première lettre de chaque titre est mise en majuscule (`capitalizeFirst`, `utils/format.ts`), les sources renvoyant parfois des titres en minuscules. Événements (Ticketmaster → OpenAgenda → Open Data IDF) + lieux (Mapbox POI, Nominatim), dédoublonnés et classés. → `{ venues, eventSource }`. Garde la clé Ticketmaster côté serveur. Rapidité : les sources d'événements sont lancées **en parallèle** (`firstNonEmptyParallel`, `utils/fallback.ts`), la première non vide dans l'ordre Ticketmaster → OpenAgenda → Open Data IDF gagne ; les lieux viennent de Mapbox, et Nominatim ne sert que de repli si Mapbox ne trouve rien (sa règle d'usage interdit l'autocomplétion et limite à 1 requête/s). Chaque groupe a un budget (`eventsConfig.searchBudgetMs` : événements 2,5 s, lieux 1,5 s, via `withBudget`) : une source trop lente est ignorée pour cette réponse, mais finit en tâche de fond et remplit le cache pour la suivante. Chaque fournisseur est en cache (événements 6 h, lieux 7 j). Délais d'expiration des requêtes : `eventsConfig.timeoutMs` (6 s) pour les événements, `eventsConfig.venueTimeoutMs` (4 s) pour les lieux Mapbox et Nominatim. Une expiration compte comme un échec : elle n'est pas mise en cache comme une liste vide.
- **`api/buses/search/route.ts`** — `GET`. Query `fromLat,fromLng,toLat,toLng,date?`. Meilleure liaison directe en car entre les arrêts proches (≤ 50 km) d'après `bus-network.json` ; `date` filtre les jours de circulation. → `{ connection: { operator, from, to, durationMinutes, departures[] } | null, validTo }`. Aucun appel externe, donc pas de cache.
- **`api/flights/search/route.ts`** — `GET`. Query `origin,destination` (IATA), `departure_at?`. → **Travelpayouts** `aviasales/v3/prices_for_dates` (EUR, tri prix, limit 5), cache 3 h. → `{ flights }`, ou `503 { flights: [], degraded: true }` si indisponible sans copie.
- **`api/stations/route.ts`** — `GET`. Query `lat,lng,radius(=50)?`. Cache 7 j de tous les `stop_areas` **SNCF** (paginé, Basic auth ; une page en échec fait échouer la liste, `503` sans copie). Avec lat/lng : ≤20 gares les plus proches ; sinon toutes. → `{ stations, total }`.
- **`api/trains/search/route.ts`** — `GET`. Query `from,to` (IDs SNCF), `datetime?`, `represents?` (`departure` par défaut, ou `arrival` pour « arriver avant »). → **SNCF** `/journeys` (count 5, temps réel) → `TrainDetail[]` + coords + tarif, cache 10 min (6 h sans `datetime`). → `{ journeys }`, ou `503 { journeys: [], degraded: true }`.
- **`api/trains/route-geometry/route.ts`** — `GET`, `dynamic="force-dynamic"`. Query `from,to`. Polyligne stylée : trajet SNCF → arrêts (`vehicle_journeys`) → géométrie via **OpenRailRouting** (train) ou `fetchRoadRoute` (Mapbox Directions → OSRM) pour la marche et la route. Cache 7 j par paire de gares (Supabase). → `{ coordinates, sections, stops }`.

## Prix des transports

Paramètres communs des legs : `fromName, fromLat, fromLng, toName, toLat, toLng, datetime` (`YYYY-MM-DD` ou `YYYY-MM-DDTHH:mm`). Cache mémoire via `lib/memo-cache.ts` (`pricesConfig.quoteCacheTtl` / `fuelCacheTtl`). En-tête `X-Data-Source`.

- **`api/prices/train/route.ts`** — `GET`. → **SNCF open data** : fourchette officielle TGV INOUI / OUIGO / Intercités (min/max, `source: "tariff"`). Les gares candidates (5 au plus, 15 km autour de chaque extrémité) sont limitées à celles présentes dans les grilles (liste mise en cache 24 h) : sinon les haltes RER / TER les plus proches d'un lieu (Stade de France, La Défense) masquaient la gare grandes lignes. Les liaisons TER n'existent dans aucune grille : `{ quote: null }` et le client garde son estimation au km (« ≈ X € · Prix estimé »). **Trainline** `journey-search` n'est appelé qu'avec `TRAINLINE_LIVE_PRICES=true` : DataDome renvoie 403 aux IP serveur (Vercel, curl), l'appel est donc coupé par défaut. → `{ quote: PriceQuote | null }`, en-tête `X-Data-Source: trainline | sncf-tariffs | none`.
- **`api/prices/bus/route.ts`** — `GET`. → **FlixBus** `search/service/v4/search` (prix live du départ le plus proche). → `{ quote }`.
- **`api/prices/fuel/route.ts`** — `GET`. → API **prix-carburants** (moyenne nationale gazole + SP95). Repli `pricesConfig.fallbackFuelPrice`. → `{ pricePerLitre, gazole, sp95, e10, source }`.

Côté client : `services/prices.ts` (`quoteOptions`) cotise chaque option après `computeOptions` ; `utils/algorithms/price.ts` (`combineQuotes`) ajoute le coût d'accès (carburant + péages). Affichage : `components/trip/PriceTag.tsx`.

## Deep-links de réservation (redirections 302)

- **`api/booking/train/route.ts`** — `GET`. Résout les noms de gare → URNs **Trainline**, redirige vers `book/results` avec un adulte (`passengers[]=1995-01-01`, requis par Trainline) (A/R via `journeySearchType=return` + `inwardDate`). Repli : Google Maps transit.
- **`api/booking/bus/route.ts`** — `GET`. Résout les villes → UUIDs **FlixBus**, redirige vers `shop.flixbus.com/search` (A/R via `returnDate`). Repli : Google Maps transit.

Détails : [../features/booking-links.md](../features/booking-links.md).

## Diagnostic

- **`api/health/email/route.ts`** — `GET`. Sans param : renvoie `{ brevoConfigured, from:{name,email} }` (vérifie si `BREVO_API_KEY` est présent et ce que `EMAIL_FROM` produit). Avec `?send=1` : tente un envoi Brevo **vers l'expéditeur lui-même** (donc non abusable) et renvoie `test:{ ok, status, body }` (la réponse exacte de Brevo : 201 OK / 400 sender invalide / 401 clé invalide). Outil de debug prod — supprimable une fois l'email fiabilisé.
- **`api/dev/recap-email/route.ts`** — `GET`, **hors production uniquement** (404 sinon). Affiche l'e-mail récapitulatif tel qu'il part : voyage d'exemple (`utils/constants/recap-email-sample.ts`) ou `?uuid=` d'un voyage existant (lecture seule). `?format=text` renvoie la version texte et l'objet. Rien n'est envoyé.
