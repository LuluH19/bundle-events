# Architecture — État & persistance

[← Sommaire](../README.md)

Sur les pages avec UUID, `src/components/BundleBuilder.tsx` conserve le départ, le lieu, les dates, le sens du trajet, la préférence et les réservations. Il coordonne les changements communs à plusieurs recherches, assemble `TripSummary` et ouvre les vues et panneaux. Les cinq hooks de `src/hooks/` se répartissent le reste.

| Hook | Responsabilité |
|---|---|
| [useDepartureSearch](../../src/hooks/useDepartureSearch.ts) | Saisie, suggestions après 150 ms, géolocalisation et adresse du compte. Une saisie manuelle prime sur la localisation automatique. |
| [useVenueSearch](../../src/hooks/useVenueSearch.ts) | Événements et adresses dès deux caractères, cache, mode manuel et préremplissage des dates. |
| [useHotelSearch](../../src/hooks/useHotelSearch.ts) | Dates du séjour, ajout ou retrait de l’hôtel, recherche après 400 ms, rayon et choix de l’hôtel. |
| [useRouteOptions](../../src/hooks/useRouteOptions.ts) | Calcul des deux sens en parallèle. Chaque sens a ses propres horaires, tarifs, clés de cache et sélection dans `useRouteLeg`. |
| [useBundlePersistence](../../src/hooks/useBundlePersistence.ts) | Lecture du voyage, construction du snapshot, sauvegarde automatique, création et navigation entre étapes. |

Les effets de recherche ignorent les réponses arrivées après leur nettoyage. Les résultats d’hôtel et les tarifs tiennent compte de la préférence et des choix en vigueur à la réception. Les événements [PostHog](../features/analytics.md) restent associés aux actions qui les déclenchent.

## Snapshot

`buildSnapshot()` → `BundleSnapshot` : `departure, venue, checkin, checkout, roundTrip, outboundOption, returnOption, selectedHotel`, plus les champs optionnels ajoutés par la refonte :

| Champ | Rôle |
|---|---|
| `outboundOption` / `returnOption` | `accessMode: "transit"` pour les accès urbains. Dans `route.segments`, `localMode?` distingue les lignes locales. Sans ce champ, les anciens modes restent lisibles. |
| `preference` | `"fast" \| "cheap" \| "green"`, ou `null` quand l'utilisateur a fait un choix manuel (« Choix personnalisé »). Absent → `"fast"`. |
| `arriveBy` | Heure « arriver avant » de l'aller (`HH:mm`), facultative. |
| `leaveAfter` | Heure « partir après » du retour (`HH:mm`), facultative. |
| `booked` | `{ outbound?, hotel?, return? }` : éléments marqués « J'ai réservé ». |
| `hotelOptIn` | Aller-retour le même jour seulement. `true` si l'utilisateur a ajouté un hôtel. Absent sur un ancien voyage : on garde l'hôtel s'il y en a déjà un. |

C'est l'unique objet persisté (JSONB) dans Supabase (voir [schéma](../database/schema.md)). Les anciens snapshots restent lisibles (champs optionnels). `checkin` / `checkout` sont désormais des dates `YYYY-MM-DD` ; une ancienne valeur avec heure est encore acceptée.

## Dérivés

- `sameDay` : aller-retour avec `checkout` = `checkin`. Le retour doit partir après l'arrivée.
- `withHotel` : `false` pour un aller-retour le même jour, sauf si `hotelOptIn` (l'utilisateur a ajouté un hôtel). Pas de recherche d'hôtel tant qu'il est `false`.
- `stayCheckout` : `checkout` si séjour sur plusieurs jours, sinon `checkin + 1 jour` (aller simple, ou hôtel ajouté sur un aller-retour dans la journée).
- `tripTotal` (`utils/trip.ts`) : aller + hôtel × nuits + retour.

## Choix automatiques

- Trajets : à chaque calcul (`computeOptions`), on garde l'option déjà choisie si elle existe encore, sinon `pickOption(options, preference)`. Pour les anciens accès train/bus estimés, `restoreOptionId` privilégie le nouvel accès urbain du même mode principal, puis une autre variante de ce mode.
- Prix réels : l'aller et le retour sont chiffrés séparément (l'aller avec l'heure d'arrivée souhaitée), souvent après le premier choix fait sur les prix estimés. À l'arrivée des tarifs d'un trajet, si une préférence est active et que ce trajet n'est pas marqué « réservé », `followPreference` le re-choisit sur les vrais prix ; un choix manuel (`preference = null`) est gardé.
- Hôtel : à l'arrivée des résultats LiteAPI, si aucun hôtel n'est choisi, `pickHotel(résultats, salle, preference)`.
- Puce de préférence : re-choisit les trois éléments et retire le statut « réservé » de ceux qui changent.
- Choix manuel dans un panneau : `preference = null` et l'élément repasse « à réserver ».
- Changement de dates : l'hôtel est re-choisi pour les nouvelles dates et tous les statuts « réservé » sont remis à zéro. Si l'aller et le retour tombent le même jour, l'hôtel est retiré (`hotelOptIn` repasse à `false`) tant que l'utilisateur n'en ajoute pas un.

## Hydratation

Au montage, `readTripCache(uuid)` (`src/utils/trip-cache.ts`, cache mémoire côté client) fournit le snapshot, les options aller/retour, les hôtels, les horaires et les clés de calcul (`optionsKey`, `hotelsKey`, `outTimesKey`, `retTimesKey`, `outPricesKey`, `retPricesKey`). Les effets réutilisent les résultats si la clé correspond. Dans `useBundlePersistence`, `liveTripRef` regroupe le snapshot, les résultats et les clés du même rendu pour que `rememberTrip` écrive un ensemble cohérent.

Sans cache, `fetchBundle(uuid)` recharge le voyage. Sur la page de modification, la géolocalisation et le domicile automatiques attendent la fin de la lecture et respectent le départ restauré.

Si une ancienne option n’a pas de liste `route.segments`, `useRouteLeg` conserve son identifiant pour retrouver le choix au recalcul. Pendant ce temps, la sauvegarde automatique et l’écriture avant navigation sont suspendues. Le cache mémoire transmet les identifiants en attente (`pendingRouteIds`) à l’étape suivante sans marquer les options comme chargées. Ces identifiants restent locaux. Si le calcul échoue ou ne donne aucune option pour ce trajet, le voyage enregistré reste intact. Les écritures reprennent après reconstruction ou changement du départ ou du lieu.

Si le voyage n’existe pas, le navigateur revient à `/`. En cas d’échec de lecture (réseau, 500), `loadFailed` bloque la sauvegarde automatique et celle de `go()` pour éviter d’écraser le voyage par un état vide.

## Persistance et reprise sur erreur

1. **Débounce (600 ms)** : un `useEffect` sauve le snapshot via `updateBundle` 600 ms après tout changement (panneaux, préférences, « J'ai réservé »).
2. **Flush avant navigation** : `go()` écrit le cache (`writeTripCache`) et lance `updateBundle(uuid, buildSnapshot())` sans l'attendre, puis `router.push`. La sauvegarde débouncée étant annulée au démontage, ce flush garde Supabase à jour.
3. **Nouvel essai** (`services/bundles.ts`) : une erreur réseau ou une erreur serveur (5xx, ex. Supabase injoignable un instant) relance la sauvegarde après 1,5 s puis 5 s (`UPDATE_RETRY_DELAYS_MS`). Un refus (4xx) n'est pas relancé, et un essai est abandonné si une sauvegarde plus récente du même voyage est partie entre-temps : un ancien état n'écrase jamais le dernier.
4. **Ordre garanti par le serveur** : chaque sauvegarde part tout de suite avec `savedAt` (horodatage croissant, `services/bundles.ts`). `PATCH /api/bundles/[uuid]` ne l'applique que si le voyage enregistré n'a pas de `savedAt` ou un `savedAt` plus ancien (`data->>savedAt`), sinon il répond `{ ok: true, stale: true }` sans écrire. Un `savedAt` impossible (absent, avant 2024, plus de 5 min dans le futur) est remplacé par l'heure du serveur (`normalizeSavedAt`), et une valeur enregistrée dans le futur ne bloque plus le voyage. Supabase répondant parfois en plus de 10 s, une ancienne sauvegarde arrivait après une plus récente et l'écrasait (préférence et « J'ai réservé » perdus au rechargement). Un état identique au dernier enregistré n'est pas renvoyé.
5. **Sauvegarde en cours au rechargement** : tant que le serveur n'a pas confirmé une sauvegarde, sa copie reste dans `sessionStorage` (`be-pending-save:<uuid>`). Au chargement, `fetchBundle` la reprend si son `savedAt` est plus récent que celui de la base, et l'autosave la renvoie. Elle est oubliée dès que le serveur l'a, la refuse (4xx) ou garde une version plus récente. Sans cela, recharger juste après « J'ai réservé » relisait l'ancienne version, puis la renvoyait avec un horodatage plus récent.

> **Règle générale** : toute action qui sélectionne quelque chose **puis navigue dans le même clic** doit persister la valeur explicitement avant `router.push` (ne pas compter sur `setState` + débounce). Depuis la refonte, les choix se font dans des panneaux sans navigation, donc ce cas ne se présente plus.
