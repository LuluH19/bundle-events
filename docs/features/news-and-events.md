# Actualités et page Événements

[← Sommaire](../README.md)

Deux sections publiques, faites pour le référencement : `/actualites` (articles) et `/evenements` (événements à venir). Elles partagent le gabarit `PageShell` (`src/components/layout/PageShell.tsx` : en-tête inchangé, fil d'Ariane, pied de page commun `Footer`).

## Actualités

### Où sont les articles

Un article = un fichier JSON dans `src/content/news/<slug>.json`. Pas de base de données ni de lib Markdown : le contenu est une liste de blocs typés (`h2`, `p`, `ul`, `img`, type `NewsArticle` dans `src/types/news.ts`), rendus par React, donc sans HTML brut ni risque d'injection.

```json
{
  "slug": "trains-noel-2026-vacances-billets-greves",
  "title": "Trains de Noël 2026 : vacances, billets et grèves, le point",
  "description": "110 à 160 caractères, affichée par Google sous le titre.",
  "publishedAt": "2026-11-28",
  "updatedAt": "2026-12-02",
  "author": "Équipe Bundle Events",
  "tags": ["SNCF", "vacances de Noël 2026"],
  "lead": "Le chapeau, affiché en gras sous le titre.",
  "cover": { "src": "/images/news/hellfest.jpg", "alt": "…", "width": 1600, "height": 900, "caption": "…", "credit": "…" },
  "blocks": [
    { "type": "h2", "text": "…" },
    { "type": "p", "text": "…" },
    { "type": "ul", "items": ["…"] },
    { "type": "img", "image": { "src": "…", "alt": "…", "width": 1200, "height": 800 } }
  ],
  "sources": [{ "title": "…", "publisher": "…", "url": "https://…" }]
}
```

`updatedAt` et `cover` (image en avant) sont facultatifs. `parseNewsArticle` (`src/utils/news.ts`) valide chaque fichier et fait échouer la build et les tests s'il ne respecte pas les règles : slug en minuscules et tirets égal au nom du fichier, titre de 70 caractères au plus, description de 110 à 160 caractères, dates `AAAA-MM-JJ`, au moins un `h2`, au moins deux sources en `https`. Une image (`cover` ou bloc `img`) a un texte alternatif (200 caractères max), une largeur et une hauteur en pixels, une légende (300) et un crédit (120) facultatifs ; sa source est un chemin de `public/` ou un fichier du bucket `news-images` (`isNewsImageSrc` : https, pas de `..`, pas de paramètres). `src/__tests__/news.test.ts` charge tous les fichiers réels du dossier, donc un article mal formé est bloqué en CI.

Les images des articles sont rangées dans `public/images/news/`, en JPEG 1600×900 (le webp n’est pas repris dans l’image de partage). Choisir des photos en CC0 ou du domaine public, sans filigrane : aucun crédit n’est exigé. Une photo sous une autre licence doit avoir son `credit`. Une image qui ne montre pas l’événement de l’article le dit dans sa légende. Provenance des images actuelles :

| Fichier | Source | Licence |
| --- | --- | --- |
| `foule-concert-festival.jpg` | [rawpixel 5926941](https://www.rawpixel.com/image/5926941/photo-image-public-domain-people-free) | CC0 |
| `marche-de-noel-strasbourg.jpg` | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Strasbourg_capitale_de_No%C3%ABl.jpg) | Domaine public |
| `rugby-stade-twickenham.jpg` | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:2024_Gallagher_Premiership_Rugby_Final.jpg) | CC0 |
| `tgv-inoui-ouigo-gare-rennes.jpg` | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:TGV_OuiGo_764_%26_2N2_826,_Rennes.jpg) | CC0 |
| `ouigo-gare-valence-tgv.jpg` | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Ouigo_TGV_trainset.jpg) | CC0 |
| `arc-de-triomphe-nuit.jpg` | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Arc_de_Triomphe_de_l%27%C3%89toile_at_night_vertical_fix.jpg) | CC0 |
| `concert-public-lumieres-jaunes.jpg` | [StockSnap 5FGWJW4Z5D](https://stocksnap.io/photo/concert-show-5FGWJW4Z5D) | CC0 |
| `aeroport-roissy-porte-embarquement.jpg` | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Charles_de_Gaulle_International_Airport_in_France.jpg) | CC0 |

Les articles sont créés avec le skill d'équipe `bundle-news` (dépôt bundle-events-skills), qui cherche l'actualité, recoupe les faits et écrit le fichier.

Un admin peut aussi publier, modifier ou supprimer un article directement sur le site, sans pull request : voir [Administration](./admin.md). Une `publishedAt` future programme l'article (voir [Programmer un article](./admin.md#programmer-un-article)) : tant que le jour n'est pas arrivé, il n'apparaît nulle part côté public. Ces articles sont rangés dans la table `news_articles`, au même format et avec les mêmes règles de validation. `getAllNews()` (`src/services/news.ts`, asynchrone) fusionne les deux sources ; en cas de slug commun, le fichier l'emporte. Si la base ne répond pas, seuls les fichiers sont affichés.

### Pages

- `/actualites` (`src/app/actualites/page.tsx`) : liste du plus récent au plus ancien, avec l'image en avant en haut de la carte quand il y en a une (`getAllNews`, `src/services/news.ts`). Générée au build puis régénérée à la demande après chaque écriture de l'admin (`revalidate = 3600` en filet de sécurité).
- `/actualites/<slug>` (`src/app/actualites/[slug]/page.tsx`) : générée au build (`generateStaticParams`) ; un article publié depuis l'admin après le build est rendu à la première visite (`dynamicParams = true`) puis mis en cache. Un slug inconnu donne 404. Titre sans le suffixe « · Bundle Events » (`title.absolute`) pour rester sous ~60 caractères dans Google. image en avant sous le chapeau et images du contenu (`components/news/NewsFigure.tsx`, `next/image`, légende et « Photo : crédit »), Open Graph `article` avec dates et tags, JSON-LD `NewsArticle` + `BreadcrumbList` (`buildNewsArticleJsonLd`, l'image en avant en premier dans `image`), image de partage propre à l'article (`opengraph-image.tsx` du même dossier : l'image en avant en fond avec le titre si elle est en JPEG ou PNG, sinon le visuel aux couleurs du site), encart « Organiser mon voyage », sources en liens externes, « À lire aussi ».

## Page Événements

`/evenements` (`src/app/evenements/page.tsx`) liste les événements à venir des villes de `EVENT_CITIES` (`src/utils/constants/cities.ts`, les mêmes que les puces de l'accueil), au plus `eventsConfig.eventsPageLimit` (12) par ville, via `listCityEvents` (`src/services/event-search.ts`) : mêmes sources et même cache partagé que « Des idées de sortie ». Rendu côté serveur et régénéré toutes les 6 h (`revalidate = 21600`), donc lisible par les moteurs. Une ville sans résultat est masquée dans la liste par défaut quand « Toutes » est choisi (avec un filtre de type ou de date, une ville sans résultat sur la période affiche « Rien de prévu à … », et un échec de chargement propose « Réessayer ») ; si tout échoue, un message renvoie vers la recherche.

Les filtres sont dans un composant client, `src/components/EventsBrowser.tsx`, qui affiche le même bloc de filtres que l'accueil (`src/components/EventFilters.tsx` : Type, Ville, Quand, dans cet ordre et avec les mêmes libellés, dans un groupe « Filtrer les événements », issue #266) ; il reçoit les groupes rendus par le serveur ; la page reste un composant serveur et son rendu par défaut (toutes les villes, toutes les dates) et son JSON-LD ne changent pas (issue #251) :

- **Type** (`Dropdown`, mêmes types que l'accueil : `EVENT_CATEGORIES`) : « Tout » ou un type. Un type choisi redemande les événements de chaque ville affichée avec `&category=<id>`, comme une période.
- **Ville** (`Dropdown`) : « Toutes » ou une des villes de `EVENT_CITIES`, la même liste que sur l'accueil. Une ville choisie n'affiche que sa section (« Rien de prévu à … » si elle n'a rien). Les sections gardent leur `id` (`cityAnchor`), donc `/evenements#paris` défile toujours jusqu'à la ville, avec « Toutes » sélectionné.
- **Quand** (`EventDateFilter`, le même que sur l'accueil) : Toutes les dates, Aujourd'hui, Ce week-end, Cette semaine, Ce mois-ci, Choisir un jour (champ date natif, entre aujourd'hui et `MAX_DATE_HORIZON_DAYS` = 400 jours ; une saisie incomplète, passée ou trop lointaine garde le dernier jour valide). Une période active redemande les événements de chaque ville affichée pour cette fenêtre (`searchEventIdeas` de `src/services/events.ts` → `/api/events/search?cities=<ville>&from=…&to=…`, au plus `eventsConfig.ideasLimit` par ville) et ne garde que ceux qui ont lieu pendant la fenêtre (`isInDateWindow`). Squelettes de chargement par ville, message « Rien de prévu [en <type>] à <ville> [<période>] » par ville, ou un seul message si aucune ville n'a d'événement. Les réponses sont gardées en mémoire par ville, type et fenêtre. « Tout » et « Toutes les dates » ensemble réaffichent la liste rendue par le serveur.

### Événements à la une et lieux permanents (issue #266)

Dans chaque liste (une ville sur `/evenements`, la section « Des idées de sortie » sur l'accueil, donc par type quand un type est choisi), jusqu'à 3 événements majeurs passent en tête avec un contour `billet` et la pastille « À la une » (`featureMajorEvents`, `src/utils/algorithms/event-prominence.ts`). Un événement est majeur quand son score `eventProminence` atteint 3, à partir des données du fournisseur : artistes ou équipes nommés (`details.performers`) +2, prix de départ (`details.price`) +1, image (`details.image`) +1, jauge d'au moins 5 000 places (`capacity`) +2. Un événement sans date ou annulé vaut 0. À score égal, l'ordre des dates est gardé ; les autres cartes suivent dans leur ordre d'origine. En pratique, ce sont surtout les concerts et matchs Ticketmaster avec affiche et prix ; une liste OpenAgenda seule n'a souvent aucun événement à la une.

Les lieux permanents ne sont jamais présentés comme des événements datés : les listes d'événements par ville (`eventsInCity`, utilisée par les idées et par `/evenements`) ne gardent que les événements avec une date de début valide et étalés sur au plus `eventsConfig.maxEventSpanDays` (31) jours (`isDatedEvent`, `src/utils/event-dates.ts`). Côté OpenAgenda, `isShortEvent` écarte aussi un enregistrement sans date de début ou de fin. Les lieux Mapbox et Nominatim n'apparaissent que dans la recherche libre, sans date.

Chaque carte est un lien `venueLink(v)` (`src/utils/venue-link.ts`) vers l'accueil : `/?evenement=<nom>&lat=…&lng=…&id=…&ville=…&adresse=…&date=…&debut=AAAA-MM-JJ&heure=HH:MM&fin=AAAA-MM-JJ`. Au chargement de l'accueil, `HomeClient` lit ces paramètres (`parseVenueLink` : nom requis, coordonnées valides, textes tronqués à 200 caractères, `debut` et `fin` gardés seulement au format `AAAA-MM-JJ`, `heure` seulement au format `HH:MM` et avec `debut`), présélectionne l'événement comme un clic dans la recherche (source analytics `events_page`) et préremplit donc les dates du calendrier avec celles de l'événement (`eventTripDates`), puis remet l'URL à `/`.

Sur l'accueil, « Des idées de sortie » utilise le même composant `EventFilters` (voir [user-flow.md](./user-flow.md)), et un lien « Voir tous les événements » vers `/evenements`, ou vers `/evenements#<ville>` si une ville est choisie (`cityAnchor`).

## Référencement

Le sitemap contient `/`, `/evenements`, `/actualites` et chaque article (date de mise à jour comme `lastModified`) ; `llms.txt` présente les deux sections. Voir [seo.md](./seo.md).

Sur `/evenements`, le JSON-LD (`buildEventsJsonLd`, `src/utils/seo.ts`) décrit la liste (`ItemList`) et ses événements (`Event`) à partir des cartes affichées. Chaque événement balisé a un nom, une date de début valide, une date visible et un lieu ; sinon il n’est pas balisé, et sans aucun événement restant la page n’a pas de JSON-LD d’événements. Les champs recommandés par la Search Console viennent des détails renvoyés par le fournisseur (`Venue.details`, voir [APIs externes](../api/external-apis.md)) :

- `endDate` : la date de fin du fournisseur si elle est valide et ne précède pas le début, sinon la date de début.
- `eventStatus` : valeur `https://schema.org/…` (annulé, reporté, reprogrammé), par défaut `EventScheduled`.
- `eventAttendanceMode` : toujours `OfflineEventAttendanceMode`. Un événement en ligne ou déplacé en ligne n'est pas balisé, car Google demande alors un `VirtualLocation` avec son lien, qu'aucun fournisseur ne donne ; un événement mixte est balisé pour sa partie sur place.
- `location` : `Place` avec le nom de la salle quand il est connu et l’adresse affichée.
- `description` : celle du fournisseur nettoyée (`cleanText`, `src/utils/format.ts` : balises HTML retirées, entités de base décodées, espaces réduits, 300 caractères au plus terminés par « … »), sinon générée à partir de la carte : « Nom : date affichée, salle (ou adresse). ».
- `image` (une seule, en tableau), `offers` (`Offer` avec le lien de billetterie, et le prix minimum et la devise s’ils sont connus), `performer` (`PerformingGroup`) et `organizer` (`Organization`) : seulement si le fournisseur les donne. L’image et le lien de billetterie ne sont repris que s’ils sont en `https` ; sans lien de billetterie, pas d’`offers`.

Les billets de lieux ouverts toute l’année (aquarium, musée de cire, collections permanentes, visite de stade) ne sont pas déclarés comme `Event`. Une courte liste de motifs sur le nom, sans tenir compte de la casse ni des accents, les écarte du JSON-LD (`PERMANENT_PLACE_TICKETS` : « … - basse / haute saison » en fin de nom, « billet daté » ou « billet non daté » en fin de nom, éventuellement suivi de l'année, « collections permanentes » / « coll. permanentes », « stadium tour » avec « visite »). Ces cartes restent affichées sur la page. Les motifs collent à la formulation des billets pour ne pas écarter un concert (« MUSE - STADIUM TOUR 2026 », « HELLFEST - BILLET DATÉ VENDREDI ») ou une pièce intitulée « Haute saison » ; sans la classification Ticketmaster, ils ne repèrent pas tous les billets de ce type. Les expositions (« ENTRÉE SIMPLE », « EXPOSITION … ») et les visites guidées datées restent balisées. L’éligibilité aux résultats enrichis de Google demande aussi une URL dédiée à chaque événement. [Critères de Google](https://developers.google.com/search/docs/appearance/structured-data/event#technical-guidelines)

## Catalogue 2027

Vercel Cron lance `GET /api/sync_events` chaque jour à 03 h 15 UTC, soit 04 h 15 à Paris en hiver et 05 h 15 en été. La fonction Python vérifie le jeton Bearer `CRON_SECRET` de production. Elle utilise `TICKETMASTER_API_KEY`, `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` côté serveur. Les déploiements de production doivent inclure `vercel.json`, `api/sync_events.py` et les modules Python de `scripts/`. Vérifier les exécutions dans Vercel → Cron Jobs et les journaux de la fonction. Une réponse 200 contient l’horodatage UTC du catalogue publié. Une erreur de collecte renvoie 503 et conserve le catalogue précédent.

Le bucket privé Supabase Storage `event-catalog` contient des fichiers versionnés. Chaque commune occupe un bloc JSON compressé indépendamment avec gzip. La fonction vérifie la lecture d’un bloc avant de remplacer `current.gz`, qui contient l’index, les musées et le nom du fichier actif. Elle nettoie les anciennes versions inactives de plus de trois jours. Le serveur Next.js conserve l’index cinq minutes par instance et demande uniquement les octets de la commune. Le cache HTTP de la route peut ensuite prolonger la durée d’affichage. En cas d’indisponibilité du stockage, il utilise le couple `src/data/fallback.gz` et `src/data/fallback.bin` du déploiement.

### Export manuel

La commande `npm run events:sync` (Python 3.11+ sous macOS ou Linux avec les fuseaux IANA) reconstruit les deux JSON locaux exclus de Git. La clé `TICKETMASTER_API_KEY` est lue depuis l’environnement ou le fichier local `.env` ignoré par Git. Pour renouveler la copie de secours à partir de ces fichiers, exécuter `python3 scripts/event_storage.py`, puis versionner les deux fichiers compressés ensemble. Ces commandes ne modifient pas le stockage de production.

- `eventMock.json` contient les fiches géolocalisées dont au moins une période croise 2027. Chaque ligne de la liste `events` porte une fiche, son identifiant préfixé, ses coordonnées, son lien source et ses catégories booléennes déduites des types, mots-clés, titres et lieux. Les catégories peuvent se recouper ou être toutes fausses pour les autres activités. `periods` contient les couples début et fin publiés en heure locale, parfois sans heure. Une période longue peut inclure des jours de fermeture. Les bornes globales ne constituent pas un calendrier d’ouverture.
- `eventIndex.json` contient les positions et longueurs en octets UTF-8 par nom de commune normalisé. `cityCatalog` lit uniquement la plage demandée côté serveur. Ne pas reformater le fichier de données sans régénérer l’index. Des communes homonymes peuvent partager une entrée.
- La liste `museums` de l’index reprend les établissements géolocalisés du [répertoire Muséofile du ministère de la Culture](https://www.data.gouv.fr/datasets/musees-de-france-base-museofile/) (Licence Ouverte 2.0). Le filtre Musées sans date les affiche par commune. La recherche libre complète les résultats par nom à partir de trois caractères. L’inscription au répertoire ne garantit pas l’ouverture.

### Sources des événements

- Ticketmaster Discovery, préfixe `tm-`. Recherche nationale par date locale, pages de 200 résultats. Les fenêtres dépassant 1 000 résultats sont divisées récursivement. Les appels du script consomment le quota de la clé indépendamment du cache du site.
- [OpenAgenda national](https://public.opendatasoft.com/explore/dataset/evenements-publics-openagenda/) et [Île-de-France](https://opendata.iledefrance.fr/explore/dataset/evenements-publics-cibul/), préfixe `oa-`.
- [Que faire à Paris ?](https://opendata.paris.fr/explore/dataset/que-faire-a-paris-/), `paris-`, et [Nantes Métropole](https://data.nantesmetropole.fr/explore/dataset/244400404_agenda-evenements-nantes-metropole_v3/), `nantes-`.
- [DATAtourisme, réseau des organismes touristiques territoriaux](https://www.data.gouv.fr/datasets/datatourisme-la-plateforme-nationale-des-donnees-touristiques/), export national fêtes et manifestations, `dt-`.
- [Localrun.fr](https://localrun.fr/calendrier-des-courses/), Licence Ouverte 2.0, `run-`, et [Agenda du Libre](https://www.agendadulibre.org/), `adl-`.

Les identifiants identiques, liens communs et signatures identiques (nom, commune, code postal, périodes, coordonnées arrondies) sont dédoublonnés. Des différences de libellé ou de programmation peuvent laisser des doublons. Les données reflètent les annonces disponibles à `generatedAt`. La collecte 2027 couvre uniquement les données publiées par les fournisseurs.

Les recherches par ville privilégient les API en direct, puis complètent les places restantes avec les périodes du catalogue commençant après aujourd’hui en 2027, dans la limite de 31 jours par période. Les fiches OpenAgenda locales ne servent que si la requête nationale échoue. Les autres sources locales ne garantissent pas la prise en compte des annulations postérieures à l’export.
