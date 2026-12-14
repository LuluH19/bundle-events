# Algorithme de transport

[← Sommaire](../README.md)

Cœur dans **`src/utils/algorithms/routing.ts`** ; orchestration dans **`src/services/travel.ts` (`computeOptions`)**.

## Modes

`car`, `walking`, `bus`, `train`, `plane` (+ legs d'accès multimodaux).

Exports de `routing.ts` : `computeDirectRoute`, `computeBusRoute`, `computeTrainRoute`, `computePlaneRoute`, `computeMultimodalRoute`, `computeRoute`, `isShortHaulFlightBanned`, const `SHORT_HAUL_RAIL_THRESHOLD_MIN = 150`.

## Construction des segments

- `fetchRoadSegment(from,to,mode)` — géométrie réelle route/marche via `services/road-routing.ts` : **Mapbox Directions** puis **OSRM** en secours, coords `[lat,lng]`.
- `planeSegment` — arc grand-cercle (`interpolateGreatCircle`) + `estimateFlightDuration`.
- `fetchOpenRailRoutingSegment` — géométrie rail via **OpenRailRouting** (`profile=all_tracks`).
- `trainSegments` — privilégie `/api/trains/route-geometry` (sections SNCF stylées) ; repli OpenRailRouting, puis route (Mapbox/OSRM) à 200 km/h.
- `/api/trains/route-geometry` cherche les trajets du lendemain à 8 h (`geometrySearchDatetime`) et en demande 5 ; il garde celui qui a le moins de changements, puis le plus court (`representativeJourneyIndex`, `utils/algorithms/representative-journey.ts`). Avant, il prenait le premier trajet « à partir de maintenant », parfois un détour par Paris (ex. Rennes → Lyon en 6 trains), gardé une semaine en cache. Clé de cache : `geometry:v6:{from}:{to}`.
- Les étapes d'accès routières (à pied ou en voiture) sont étiquetées selon le point de correspondance et le sens : « Accès à la gare / Depuis la gare », « Accès à l'aéroport / Depuis l'aéroport », « Accès à l'arrêt de bus / Depuis l'arrêt de bus ». Elles portent `access: true` et ne comptent pas comme véhicules.
- Durée de chaque étape de train : la vraie durée de la section SNCF (`durationMinutes` renvoyé par `/api/trains/route-geometry`, depuis `section.duration`). L'estimation par la distance (120 km/h, 5 km/h à pied) ne sert plus que de repli. Toute section qui n'est pas un transport public (`public_transport`, `on_demand_transport`) est de la marche, ignorée si elle relie une gare à elle-même.
- Avion : la durée totale du trajet ajoute `AIRPORT_TIME_MIN` (110 min : `AIRPORT_CHECKIN_MIN` 90 min d'avance à l'aéroport + `AIRPORT_EXIT_MIN` 20 min de sortie, les mêmes marges que la frise horaire) aux étapes, pour comparer honnêtement avec le train porte à porte. Les étapes affichées gardent leur durée propre.
- Choix des gares (`pickStationPair`, `utils/algorithms/stations.ts`), partagé par `computeTrainRoute` et `fetchTrainInfo` pour que le trajet et les horaires du jour partent des mêmes gares : la plus proche, sauf si une grande gare est à moins de 4 km de plus (`MAIN_STATION_DETOUR_KM`). Ex. à Lyon, Part-Dieu ou Perrache plutôt que Saint-Paul, mal desservie. Une grande gare se reconnaît à son code UIC (`MAIN_STATION_UICS`) quand l'identifiant SNCF le porte (`stop_area:SNCF:87723197`), sinon à son nom (`MAIN_STATION_NAMES`, `utils/constants/main-stations.ts`, noms vérifiés contre `/api/stations`) : depuis fin 2026, Navitia renvoie des identifiants sans code UIC (`stop_area:SNC:FR::LMU:<uuid>:`). À Paris, la gare de Lyon s'appelle « Gare de Lyon » (`stop_area:IDFM:73626`).
- `computeBusRoute` — interroge d'abord `/api/buses/search` (horaires GTFS FlixBus / BlaBlaCar Bus) : vrais arrêts, durée réelle du car, opérateur dans `segment.label`. Sans liaison directe, repli sur l'estimation : gares routières de `bus-stations.ts` et `busLongSegment` (route, 55 km/h).

## Transports secondaires

`computeOptions` propose une variante `train-transit`, `bus-transit` ou `plane-transit` si au moins un accès emprunte une ligne locale. Les variantes marche et voiture restent disponibles. La déduplication tient compte des modes de chaque étape, même à durée égale.

- `accessSegments` traite séparément le départ et l’arrivée. Entre 500 m et 60 km à vol d’oiseau en métropole, `services/transit.ts` interroge [`/api/transit`](../api/internal-routes.md). Sans desserte, sans clé ou en cas de panne, cet accès revient à la marche jusqu’à 2 km (`TRANSIT_MAX_WALK_KM`) puis à la voiture. Si Mapbox et OSRM échouent aussi, l’estimation à vol d’oiseau garde ce mode (5 km/h à pied, 50 km/h en voiture). Aucun temps de métro ou de bus n’est déduit du temps en voiture.
- `sncf-transit.adapter.ts` retient le plus rapide des itinéraires entièrement locaux proposés par SNCF pour le lendemain à 8 h. Les trajets avec une section longue distance ou une ligne sans tracé exploitable sont écartés. Pour la marche, les coordonnées des deux extrémités suffisent en l’absence de tracé. Les attentes avant le premier véhicule local et après la dernière étape ne sont pas retenues, car l’heure de recherche est arbitraire. Ces horaires sont **indicatifs**. Le calcul ne vérifie pas le dernier passage le soir de l’événement.
- Exemple possible de Lille à l’Accor Arena de Bercy après le TGV à Paris Nord : RER D jusqu’à Gare de Lyon, métro 14 jusqu’à Bercy puis marche jusqu’à la salle. Si la géométrie SNCF couvre déjà le RER jusqu’à Gare de Lyon, le complément démarre à cette gare.
- Les accès portent `access: true`. Chaque véhicule local précise `localMode` (`metro`, `rer`, `tram`, `transilien`, `bus` ou `shuttle`) et le nom de sa ligne. Les étapes urbaines déjà comprises dans un parcours entre gares portent également `localMode`, sans le drapeau d’accès. Les modes historiques `train` et `bus` restent les familles de transport. Les véhicules locaux comptent pour les changements mais sont exclus du prix des billets longue distance et des liens de réservation.
- Les durées incluent les marches, les transferts et les attentes SNCF (`waitTimeMinutes` sur l’étape précédente). Les accès à pied de moins de 100 m arrondis à zéro minute disparaissent, sauf en présence d’une attente. Aucune attente n’est conservée après l’arrivée (`dropTrailingWait`). L’en-tête du trajet affiche les mêmes attentes que le détail horodaté, marges d’aéroport comprises. La carte et sa légende distinguent les lignes locales par un trait continu bleu-vert et leur libellé.
- Pour un accès urbain, `stationSearchTime` avance la recherche d’arrivée en gare ou retarde celle du départ en gare du temps nécessaire pour rejoindre la salle ou la gare. Seules les sections entre gares sont remplacées par les horaires SNCF du jour. Les accès restent calés sur le premier départ et la dernière arrivée sans battement forfaitaire supplémentaire. Pour rechercher les horaires et le prix d’un vol, le calcul ajoute les 90 min d’enregistrement à la durée d’accès, y compris si le décollage tombe le lendemain.

## Seuils de mode (distance à vol d'oiseau)

| Mode | Condition |
|---|---|
| marche | `< 8 km` |
| voiture | toujours |
| bus | `> 10 km` |
| train | `> 20 km` |
| avion | `> 200 km` **et non interdit** |

## Interdiction des vols courts (loi française 2h30)

`isShortHaulFlightBanned` :
1. Les deux points en **France métropolitaine** (`isInMetropolitanFrance` : lat 41.2–51.2, lng −5.4–9.8).
2. `railJourneyDurationMin` calcule le meilleur temps de train réel : gares proches → paires SNCF → `railMainLegForPair` (`/api/trains/search`) isolant **le tronçon principal longue distance** (exclut RER/Transilien/Métro/Tram/Bus/Navette/Car via `LOCAL_RAIL_MODES`, tronçon ≥ `MIN_MAIN_LEG_MIN` = 25 min).
   Le résultat est mémorisé par paire de villes (~1 km) pour la session (`railDurationCache`, échecs non mémorisés), et chaque appel `/api/trains/search` sans `datetime` est en cache serveur 6 h : les jusqu'à 9 appels SNCF ne sont payés qu'une fois par paire ([cache des APIs](../architecture/api-cache.md)).
3. Si un tronçon rail existe et dure `< 150 min` (2h30) → avion **interdit**, remplacé par un trajet train.

La loi vit **uniquement dans le routing** ; aucun garde-fou dans `booking.ts`.

## Multimodal & géodésie

`computeMultimodalRoute` évalue les candidats **en parallèle**, retourne le plus rapide ; `buildResult` retire d'abord les étapes vides (`removeEmptySegments`, `utils/algorithms/empty-segments.ts` : durée arrondie à 0 min et moins de 100 m, au moins une étape gardée), puis agrège et pose `isMultimodal`. Ces étapes venaient des sections SNCF sans transport (liaisons `crow_fly` de 0 m en début et fin de trajet, affichées comme un faux « train », et transferts de 0 m dans une même gare). `/api/trains/route-geometry` traite désormais `crow_fly` comme de la marche et l'ignore quand il relie une gare à elle-même.

`src/utils/algorithms/geodesic.ts` : `haversineDistance` (km, R=6371), `interpolateGreatCircle`, `estimateFlightDuration` (800 km/h + 60 min).

## Prix des transports

`computeOptions` pose d'abord un `price` via `priceEstimate(mode, km)` (classement rapide). Sur les étapes voyage et réservation, dès que les dates sont connues, `useRouteOptions` appelle `quoteOptions` (`services/prices.ts`) :

| Mode | Source live | Repli |
|---|---|---|
| avion | Travelpayouts (`/api/flights/search`) | fourchette estimée (`planeEstimate`) : estimation au km, haut de fourchette × 5 si départ sous 3 jours, × 3 sous 14 jours, × 2 au-delà (`pricesConfig.planeEstimateRange`) ; affichée « de X à Y € » |
| train | tarifs SNCF open data min/max (`/api/prices/train`, codes UIC des gares proches retrouvés par distance dans le jeu open data `gares-de-voyageurs`, `sncf-tariffs.adapter.ts`) ; Trainline seulement si `TRAINLINE_LIVE_PRICES=true` | estimation km (liaisons TER absentes des grilles) |
| bus | FlixBus (`/api/prices/bus`) | estimation (BlaBlaCar Bus non coté) |
| voiture | `/api/prices/fuel` × conso + péages ; un trajet de moins d'1 € s'affiche « < 1 € » (`legCost`, `utils/format.ts`), pas « ≈ 0 € » | `pricesConfig.fallbackFuelPrice` |
| marche | 0 | — |

`bookableSpans` aligne le prix sur chaque bouton « Réserver sur … » : **le segment le plus long** par mode (ex. Rennes → Paris Montparnasse, pas toute la chaîne Mont-Saint-Michel → salle). Train : tarifs SNCF open data (min/max), sinon estimation (Trainline live en tête uniquement si `TRAINLINE_LIVE_PRICES=true`, l'API étant bloquée par DataDome depuis les serveurs). `combineQuotes` additionne ces billets + accès voiture. `modeQuotes` alimente le prix affiché sur chaque bouton.

## Empreinte carbone (état actuel)

`utils/constants/transport.ts` (`MODE_META`) expose une **bande CO₂ qualitative** (Bas/Moyen/Élevé) par mode — pas de grammes précis. Pour des chiffres exacts, il faudrait des facteurs d'émission (ex. ADEME) × `distanceKm` (déjà calculée par segment).

## Fusion des étapes & comptage des transports

`buildResult` passe les segments dans `mergeSegments` (`src/utils/algorithms/segments.ts`) avant d'agréger :
1. Supprime les segments « bruit » : début et fin sur la **même gare** (nom normalisé par `normalizeStationName` — accents, `(Ville)`/`[Ville]`, « Gare de » ignorés — **ou** distance < 150 m) et longueur < 300 m.
2. Sans traverser une attente ni une frontière entre accès et trajet principal, fusionne les segments consécutifs de **même ligne** (même mode + libellé + couleur) ou de marche consécutifs (coordonnées concaténées, distances/durées sommées).
3. Répète jusqu'à stabilité ; ne renvoie jamais un trajet vide.

`countTransports` compte les véhicules réels (`train`, `bus`, `plane` ; la marche jamais ; la voiture seulement si c'est tout le trajet) → `RouteResult.transports` / `transportsByMode`. Correspondances = `transports − 1`.

Affichage (`RoutesView`) : un seul mode → « 3 Trains » ; modes mélangés → « N transports » ; + « N correspondance(s) » si > 1 transport. L'API `/api/trains/route-geometry` ignore aussi les transferts à pied dans une même gare.

## Horaires précis et correspondances (`timed-segments.ts`)

Pour permettre au voyageur de savoir quand partir et de ne pas attendre inutilement en gare :
- `resolveTimedSegments` et `getLegTiming` (`src/utils/algorithms/timed-segments.ts`) attribuent à chaque segment son **heure exacte de départ et d'arrivée** (`departureTime`, `arrivalTime` ISO) et calculent les **temps d'attente en correspondance** (`waitTimeMinutes`).
- **Train SNCF** : aligne les segments avec les sections réelles de `TrainJourney.trains` (horaires et numéros de train SNCF), calcule le temps d'attente entre l'arrivée du premier train et le départ du suivant (`waitTimeAfterMinutes`). L'accès amont est calé à rebours pour arriver à temps en gare.
- **Avion** : cale le vol sur `FlightInfo.departureAt`, intègre la marge aéroportuaire (`AIRPORT_CHECKIN_MIN`, 90 min) et la récupération des bagages (`AIRPORT_EXIT_MIN`, 20 min), définies dans `constants/airports.ts`. Sans vol connu (pas d'horaire Aviasales), l'horaire général compte aussi ces deux marges avant et après l'avion : départ, arrivée et durée affichée concordent. Les cartes « Ton voyage » et « Réserver » affichent la durée entre l'heure de départ et l'heure d'arrivée quand elles sont connues (`spanMinutes`, `utils/format.ts`), attentes de correspondance comprises.
- **Voiture, bus, repli** : horodatage séquentiel à partir de l'heure cible (départ calculé depuis `arriveBy` pour l'aller, ou à partir de `leaveAfter` pour le retour), avec temps de battement en correspondance inter-modes.
- **Jamais de `NaN` ni de « Invalid Date »** : toute date-heure passe par `toLocalIso` (`utils/date.ts`), qui garde l'heure locale écrite, ignore un décalage (`+01:00` de Travelpayouts), un `Z` ou des millisecondes, et renvoie `null` pour une date impossible. Trois niveaux de garde :
  1. **Entrée** : `normalizeFlights` (route `/api/flights/search`, après le cache) et `formatSncfDate` ne laissent passer que des horaires valides.
  2. **Calcul** : `resolveTimedSegments` nettoie aussi ce qui vient d'un voyage enregistré. Une durée invalide compte pour 0 min, un vol ou un train sans horaire lisible bascule sur l'horaire général, une date, un `arriveBy` ou un `leaveAfter` invalide prend la valeur par défaut, et un horaire encore invalide en sortie est retiré (`undefined`).
  3. **Affichage** : `timeOf`, `formatDay`, `spanMinutes`, `formatDuration` et `formatDistance` renvoient `""` ou `null` au lieu d'afficher la valeur brute ; les cartes cachent l'horaire s'il manque.
- La date et l'heure de départ sont affichées sur chaque bloc aller et retour (`LegBlock`, `LegFacts`), sur chaque segment de transport (`SegmentList`), dans le détail des horaires SNCF (`TrainTimes`) et dans la feuille de route (`RoadmapLeg`).

## Datasets (`src/utils/constants/`)

- `airports.ts` (10 aéroports FR), `bus-stations.ts` (gares routières de secours), `bus-network.json` (réseau de cars généré par `npm run gtfs:sync`, voir [APIs externes](../api/external-apis.md)), `transport.ts` (`MODE_META`).
