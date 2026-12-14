# API — APIs externes

[← Sommaire](../README.md)

| Service | Usage | Où |
|---|---|---|
| **API Adresse (Géoplateforme)** | Autocomplétion de l'adresse de départ (1er choix) | `adapters/geocoding/geoplateforme.adapter.ts`, `services/geocoding.ts` |
| **Mapbox** | Geocoding (2e choix), recherche de lieux (POI), itinéraires route/marche (1er choix), carte (1er choix, style `outdoors-v12`) | `services/geocoding.ts`, `MapboxVenueAdapter`, `services/road-routing.ts`, `lib/map-engine.ts` |
| **MapLibre + OpenFreeMap** | Rendu de la carte (secours, sans clé) | `lib/map-engine.ts`, `TravelMap` |
| **Ticketmaster Discovery** | Événements (1er choix) | `adapters/events/ticketmaster.adapter.ts` |
| **OpenAgenda** (open data national) | Événements (2e choix) | `OpenAgendaEventAdapter` |
| **Open Data Île-de-France** | Événements (3e choix) | `OpenDataEventAdapter` |
| **LiteAPI** | Hôtels + prix (1er choix) | `adapters/hotels/liteapi.adapter.ts` |
| **Overpass** | Hôtels OSM sans prix (dernier secours de LiteAPI) | `adapters/hotels/overpass.adapter.ts` |
| **LiteAPI** | Hôtels + prix + conditions du tarif (annulation, formule) (1er choix) | `adapters/hotels/liteapi.adapter.ts` |
| **Overpass** | Hôtels OSM sans prix (secours de LiteAPI) | `adapters/hotels/overpass.adapter.ts` |
| **OSRM** | Itinéraires route/marche (secours de Mapbox Directions) | `services/road-routing.ts` |
| **OpenRailRouting** | Géométrie rail | `algorithms/routing.ts`, `/api/trains/route-geometry` |
| **SNCF** | Gares, trajets trains, sections/arrêts, accès urbains entre deux coordonnées (`/coverage/sncf/journeys`, selon la couverture locale) | `/api/stations`, `/api/trains/*`, `/api/transit` |
| **GTFS FlixBus / BlaBlaCar Bus** (transport.data.gouv.fr) | Arrêts et horaires des cars longue distance | `scripts/sync-bus-gtfs.mjs`, `/api/buses/search` |
| **Travelpayouts** (Aviasales) | Prix des vols | `/api/flights/search`, `adapters/flights/travelpayouts.adapter.ts`, `services/prices.ts` |
| **Trainline** | Deep-link de réservation. Prix du jour via `journey-search` seulement avec `TRAINLINE_LIVE_PRICES=true` : l'endpoint est protégé par DataDome (403 depuis les IP serveur, dont Vercel). Les appels serveur utilisent `User-Agent: Mozilla/5.0`, sans se faire passer pour un navigateur | `/api/booking/train`, `/api/prices/train`, `adapters/prices/trainline.adapter.ts` |
| **SNCF open data** (ressources.data.sncf.com) | Tarifs min/max TGV / OUIGO / Intercités (repli train) | `adapters/prices/sncf-tariffs.adapter.ts` |
| **FlixBus** | Deep-link + prix car | `/api/booking/bus`, `/api/prices/bus`, `adapters/prices/flixbus.adapter.ts` |
| **prix-carburants** (data.economie.gouv.fr) | Prix moyen carburant (voiture) | `/api/prices/fuel`, `adapters/prices/fuel.adapter.ts` |
| **BlaBlaCar Bus** | Lien vers le site de réservation | `utils/booking.ts` (`busConfig.operatorSites`) |
| **Kayak / Google Flights** | Deep-link vols | `utils/booking.ts` |
| **Booking.com** | Deep-link hôtel | `utils/booking.ts` |
| **Google Maps** | Itinéraires voiture/marche + replis transit | `utils/booking.ts`, routes booking |
| **Supabase** | Persistance des bundles | `lib/supabase/server.ts`, `/api/bundles/*` |
| **Brevo** | Emailing | `lib/email.ts` |
| **api.qrserver.com** | QR code du lien | `SaveBundleModal.tsx` |

Les configs (baseUrl, timeouts, clés) sont dans `src/config/*` (barrel `config/index.ts`) :
`liteapi, mapbox, map, geoplateforme, events, bus, sncf, overpass, travelpayouts, osrm, openrailwayrouting, supabase, nominatim, api-cache`. Les durées de cache et quotas sont dans `config/api-cache.ts`. Les flux GTFS sont dans `config/bus-gtfs.json` (lu aussi par le script de synchronisation).
Les configs (baseUrl, timeouts, TTL, clés) sont dans `src/config/*` (barrel `config/index.ts`) :
`liteapi, mapbox, map, geoplateforme, events, bus, sncf, overpass, travelpayouts, osrm, openrailwayrouting, supabase, nominatim, prices`. Les flux GTFS sont dans `config/bus-gtfs.json` (lu aussi par le script de synchronisation).
`liteapi, fare-conditions, mapbox, map, geoplateforme, events, bus, sncf, overpass, travelpayouts, osrm, openrailwayrouting, supabase, nominatim`. Les flux GTFS sont dans `config/bus-gtfs.json` (lu aussi par le script de synchronisation).

## Chaînes de secours

Chaque besoin a une source principale et des sources de secours. On passe à la suivante quand la source échoue (erreur HTTP, délai dépassé, clé absente) ou ne renvoie rien. L'utilitaire commun est `utils/fallback.ts` (`firstNonEmpty` / `firstNonEmptyParallel` pour les listes, `firstSuccess` pour un résultat unique), qui journalise côté serveur chaque échec non déjà traité par `api-cache` sur `console.warn` avec un message nettoyé (`sanitizeErrorMessage`, sans clé ni jeton).

| Besoin | Ordre | Où |
|---|---|---|
| Événements | Ticketmaster → OpenAgenda → Open Data IDF (les lieux Mapbox POI + Nominatim sont toujours ajoutés en parallèle) | `services/event-search.ts` |
| Hôtels | LiteAPI → hôtels déjà vus autour de la salle (sans prix) → Overpass | `/api/hotels/search` (en-tête `X-Data-Source`) |
| Adresse de départ | API Adresse → Mapbox → Nominatim (4 s max par appel ; `searchLocation` lève une erreur seulement si tous les géocodeurs appelés échouent) | `services/geocoding.ts` |
| Adresse inverse | API Adresse → Mapbox → coordonnées brutes | `services/geocoding.ts` |
| Itinéraire route/marche | Mapbox Directions → OSRM | `services/road-routing.ts` |
| Carte | Mapbox GL (style `outdoors-v12` : relief, forêts, bâtiments) → MapLibre + OpenFreeMap (sans token, ou si l'API de style Mapbox ne répond pas) | `lib/map-engine.ts` |
| Cars | Horaires GTFS → estimation (gares routières `bus-stations.ts`, 55 km/h) | `algorithms/routing.ts` |
| Prix train | Fourchette officielle SNCF open data (TGV INOUI / OUIGO / Intercités) → estimation au km côté client. Trainline journey-search en premier seulement si `TRAINLINE_LIVE_PRICES=true` | `/api/prices/train` |

**Lien avec le [cache des APIs](../architecture/api-cache.md)** : chaque maillon serveur d'une chaîne passe par `cached()` (clé par fournisseur). Le cache évite de rappeler une API pour une même requête et sert la dernière copie connue en cas de panne ; la chaîne de secours ne passe au fournisseur suivant que si le précédent n'a ni réponse ni copie. Couvert : événements, lieux (Mapbox POI, Nominatim), hôtels, SNCF, Travelpayouts. Non couvert : ce qui s'exécute dans le navigateur (adresse de départ, itinéraires `road-routing.ts`, carte), et les cars (fichier GTFS local, aucun appel).

## Ticketmaster Discovery — événements
- `GET https://app.ticketmaster.com/discovery/v2/events.json?apikey=…&keyword={q}&countryCode=FR&locale=fr-fr,fr,*&sort=date,asc` (`locale=fr-fr,fr,*` privilégie le français tout en incluant les tournées internationales en France publiées dans une autre locale).
- Les recherches par ville (idées de sortie, puces de villes, `eventsInCity`) passent `city={ville}` explicitement ; les recherches plein texte n'effectuent qu'un seul appel `keyword={q}` (sans second appel `city={q}` qui doublerait la pression sur le quota). Une réponse 200 mal formée ou contenant `fault` / `errors` lève une erreur pour ne jamais être mise en cache comme liste vide.
- Requiert `TICKETMASTER_API_KEY` (gratuite sur developer.ticketmaster.com). Sans clé, l'adapter renvoie `[]` et la chaîne passe à OpenAgenda.
- Détails gardés dans `Venue.details` (pour le JSON-LD de `/evenements`) : `venueName` (nom de la salle), `description` (`description` nettoyé, champ rempli par Ticketmaster France, sinon `info`), `image` (la plus large en 16:9, sinon la plus large, `https` seulement), `url` (page de billetterie, `https` seulement), `status` (`dates.status.code` : `onsale` / `offsale` → prévu, `cancelled` / `canceled` → annulé, `postponed`, `rescheduled` ; un code inconnu est omis), `performers` (noms des `_embedded.attractions`, 10 au plus), `organizer` (`promoter.name`), `price` (plus petit `priceRanges[].min` avec sa devise, seulement si les deux sont présents). Un champ `null` ou mal typé est ignoré, sans faire échouer la réponse. `Venue.details` n'est jamais enregistré dans un voyage : l'événement choisi ne garde que ses champs nommés (`Location`).

## OpenAgenda — événements (open data national)
- `GET https://public.opendatasoft.com/api/explore/v2.1/catalog/datasets/evenements-publics-openagenda/records`
- Même schéma que le jeu Île-de-France, filtré sur `location_countrycode = "FR"`. Aucune clé requise. Ids préfixés `oa-`.
- Détails gardés dans `Venue.details` (mêmes champs dans le jeu Île-de-France, demandés dans `select`) : `venueName` (`location_name`), `description` (`description_fr` nettoyé), `image` (`https` seulement), `status` et `attendance`. `status` et `attendancemode` arrivent en texte JSON (`{"id": 6, "label": {…}}`) ; un texte illisible est ignoré. Statuts : 1 et 5 (complet) → prévu, 2 → reprogrammé, 3 → déplacé en ligne, 4 → reporté, 6 → annulé. Participation : 1 → sur place, 2 → en ligne, 3 → mixte. Un id inconnu est omis, un champ vide aussi.
- Les deux jeux OpenData contiennent aussi des activités permanentes publiées comme un seul événement sur plusieurs années (« 2021 - 2027 »). On les écarte : début il y a au plus `eventsConfig.maxEventSpanDays` (31) jours (`firstdate_begin >= now(days=-31)`) et durée totale de 31 jours au plus (`isShortEvent`).
- Chaque événement porte aussi `startDate` / `endDate` (`YYYY-MM-DD`, jour à Paris via `parisIsoDate`) : `firstdate_begin` / `lastdate_end` pour OpenData, `dates.start.localDate` pour Ticketmaster. Le lieu choisi les garde (`Location.startDate` / `endDate`) pour marquer ces jours dans le calendrier. Clé de cache des recherches : `events:v7:…` pour Ticketmaster (invalidant les réponses `v6` mises en cache avant l'ajout du repli de locale `fr-fr,fr,*`) et `events:v6:…` pour les autres fournisseurs (OpenAgenda, Open Data IDF, Mapbox, Nominatim), se terminant par la fenêtre de dates `from:to` (vide sans fenêtre) ; les réponses `v4` n'avaient pas les détails `details` décrits ci-dessus. Avec une fenêtre de dates (filtre « Quand », issue #251), la recherche par ville de Ticketmaster ajoute `startDateTime=<from>T00:00:00Z` et `endDateTime=<to>T23:59:59Z`, et celle d'OpenData remplace `firstdate_begin >= now()` par `lastdate_end >= date'<from>'` et `firstdate_begin < date'<to + 1 jour>'` (événements qui ont lieu pendant la fenêtre), plus `firstdate_begin >= date'<from − maxEventSpanDays>'` et `lastdate_end < date'<to + maxEventSpanDays + 1>'` pour que les expositions étalées sur des années n'occupent pas toutes les lignes avant d'être écartées par `isShortEvent`. Avec une fenêtre, OpenData demande `limit × 5` lignes (100 au plus) au lieu de `limit × 2`, pour garder assez d'événements courts. Si la fenêtre commence aujourd'hui (jour de Paris), OpenData remplace `lastdate_end >= date'<from>'` par `lastdate_end >= now()` et Ticketmaster part de l'heure actuelle (`startDateTime` = maintenant), pour ne pas lister des séances déjà terminées dans la journée. Sans fenêtre, rien ne change. La requête envoyée à OpenData remplace traits d'union et apostrophes par des espaces : « Tout-petit festival » trouve l'événement.

## Open Data Île-de-France — événements (Cibul)
- `GET https://opendata.iledefrance.fr/api/explore/v2.1/catalog/datasets/evenements-publics-cibul/records`
- Utilisé par `OpenDataEventAdapter` (recherche plein texte sur `title_fr`, événements à venir uniquement). Aucune clé requise.

## Mapbox Search Box (POI) — lieux
- `GET https://api.mapbox.com/search/searchbox/v1/forward?q={query}&types=poi&country=fr`
- Utilisé par `MapboxVenueAdapter` pour trouver stades, parcs, salles (ex. Stade de France) en France entière. Requiert `NEXT_PUBLIC_MAPBOX_TOKEN`.
- Mapbox renvoie tous les commerces qui portent le nom cherché (ex. « Céline » : boutiques, avocat, coiffeur). On ne garde que les lieux dont `poi_category_ids` contient une catégorie de `mapboxConfig.venueCategoryIds` (salle de concert, théâtre, stade, parc d'attractions…).
- Délai d'expiration : `eventsConfig.venueTimeoutMs` (4 s).

## OpenStreetMap Nominatim — lieux et secours du geocoding
- `GET https://nominatim.openstreetmap.org/search?q={query}&format=jsonv2&countrycodes=fr`
- Utilisé par `OsmVenueAdapter` (côté serveur, avec `User-Agent: bundle-events`) et en dernier recours par `searchLocation`. Seuls les lieux dont le `type` OSM est dans `nominatimConfig.venueTypes` sont gardés (stade, théâtre, salle de concert, parc d'attractions, parc…), pas les commerces ni les hameaux homonymes. Aucune clé ; politique d'usage : ~1 requête/s max, pas d'usage intensif.
- Délai d'expiration de `OsmVenueAdapter` : `eventsConfig.venueTimeoutMs` (4 s).

## API Adresse (Géoplateforme) — adresses
- `GET https://data.geopf.fr/geocodage/search?q={q}&index=address&limit=5&autocomplete=1` et `/geocodage/reverse?lon=&lat=`
- Service de l'État (IGN), gratuit, sans clé, CORS ouvert. Appelé depuis le navigateur.

## Mapbox Directions — itinéraires
- `GET https://api.mapbox.com/directions/v5/mapbox/{driving|walking}/{lng,lat;lng,lat}?geometries=geojson&overview=full`
- Utilise `NEXT_PUBLIC_MAPBOX_TOKEN`. Au-delà de 25 points (sections SNCF longues), Mapbox refuse et OSRM prend le relais.

## OpenFreeMap — fond de carte
- Style `https://tiles.openfreemap.org/styles/liberty`, rendu avec MapLibre GL (v6, imports nommés). Gratuit, sans clé. Utilisé seulement en secours : moins détaillé que Mapbox `outdoors` (peu de différence visible entre forêts et villes aux zooms régionaux). L'attribution OpenFreeMap / OpenStreetMap est affichée (bouton ⓘ replié).

## GTFS cars — FlixBus et BlaBlaCar Bus
- Flux publiés sur transport.data.gouv.fr (obligation LOM). URLs dans `config/bus-gtfs.json`.
- `npm run gtfs:sync` télécharge les flux, garde les arrêts en France (`stop_timezone = Europe/Paris`), calcule pour chaque paire d'arrêts reliés directement les départs (heure, durée, jours de circulation sur 90 jours) et écrit `utils/constants/bus-network.json` (~250 Ko).
- À relancer régulièrement (horaires valables jusqu'à `validTo` dans le fichier). Le fichier n'est lu que côté serveur (`/api/buses/search`).
