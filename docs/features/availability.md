# Disponibilité réelle (#139)

Objectif : dire sur Bundle Events si l'hôtel et les places sont vraiment disponibles aux dates du voyage, au lieu d'envoyer le voyageur vérifier chez le partenaire. La réservation et le paiement restent chez le partenaire : nous ne vendons rien.

## Ce qu'affiche l'app

Chaque hôtel et chaque trajet à réserver porte une ligne d'état (`components/trip/Availability.tsx`, `AvailabilityNote`) :

- **« Chambre disponible à tes dates »** / **« Places disponibles à cette date »** (vert `ok`, icône coche) : un partenaire a renvoyé une offre réservable pour ces dates il y a moins de `availabilityConfig.maxAgeMs` (6 h, `src/config/availability.ts`).
- **« Disponibilité à confirmer sur Booking.com / Trainline / Kayak… »** (gris, icône info) : aucune source ne sait le dire, ou la vérification est trop ancienne.
- Rien pour un trajet en voiture ou à pied : il n'y a rien à réserver.

Elle apparaît dans « Changer d'hôtel » (`HotelPicker`), sur Ton voyage (`TripView`) et sur Réserver (`BookView`). Le bouton « Voir sur Booking » de chaque hôtel, qui servait à vérifier la disponibilité ailleurs, est supprimé (événement PostHog `hotel_availability_opened` retiré).

## Règles (`src/utils/availability.ts`)

- Une offre est datée par le serveur au moment où le partenaire l'a confirmée : champ `availabilityCheckedAt` (ISO) sur `HotelMapItem` et sur `PriceQuote`. Aucune liste de partenaires n'est codée en dur : seules les sources qui confirment une offre réservable posent ce champ.
- `hotelAvailability(hotel)` : disponible si l'hôtel a un prix et une vérification récente.
- `optionAvailability(option)` : `none` sans trajet à billet, sinon disponible seulement si **tous** les tronçons à billet ont une vérification récente (`combineQuotes` garde la plus ancienne date, et aucune si un tronçon n'en a pas).
- `bookableHotels(list)` : dès qu'au moins un hôtel est confirmé, les hôtels que LiteAPI a renvoyés **sans tarif** ne sont plus proposés.
- `pickHotel` choisit d'abord parmi les hôtels confirmés, puis parmi ceux qui ont un prix, puis parmi tous.
- Un voyage rouvert plus tard affiche « à confirmer » tant que les offres n'ont pas été recherchées à nouveau ; l'hôtel choisi est remplacé par sa version fraîche dès que la recherche d'hôtels revient.

## Étude de faisabilité par partenaire

| Partenaire | Ce que l'API dit vraiment | Disponibilité réelle ? |
|---|---|---|
| **LiteAPI** (hôtels) | `/hotels/rates` ne renvoie que les hôtels qui ont un tarif réservable pour ces dates et cette occupation (2 adultes). Cache 1 h, copie de secours jusqu'à 24 h. | **Oui.** Daté à la réception du tarif. Une copie de plus de 6 h repasse « à confirmer ». |
| **Booking.com** (lien de réservation) | Pas d'API publique. L'API Affiliate Partner exige un compte partenaire validé. | **Non.** L'état affiché vient de LiteAPI pour le même hôtel ; le prix et le stock chez Booking peuvent différer. |
| **OpenStreetMap / Overpass** (hôtels de secours) | Liste d'établissements, sans tarif ni stock. | **Non** : « à confirmer ». |
| **Trainline** (trains) | `journey-search` renvoie les trajets avec un prix en vente, donc des places. Bloqué par DataDome depuis les IP serveur : coupé par défaut (`TRAINLINE_LIVE_PRICES`). | **Oui quand l'appel est activé et passe**, sinon « à confirmer ». |
| **SNCF** (grilles open data, horaires Navitia) | Fourchette de prix officielle et horaires réels, sans stock de places. SNCF Connect n'a pas d'API de réservation publique. | **Non** : « à confirmer ». |
| **FlixBus** (bus) | La recherche renvoie les départs avec `status: "available"` et leur prix. | **Oui.** |
| **BlaBlaCar Bus** | Pas d'API publique de prix ni de stock. | **Non** : « à confirmer ». |
| **Travelpayouts / Aviasales** (avions) | `prices_for_dates` renvoie des prix trouvés par d'autres voyageurs ces derniers jours, pas une recherche en temps réel. La recherche temps réel demande un accès partenaire validé ; Kayak n'a pas d'API publique. | **Non** : « à confirmer ». |
| **Voiture** | Rien à réserver. | Sans objet. |

## Ce qui reste impossible aujourd'hui

- Garantir le stock **chez le site où l'on réserve** (Booking.com, SNCF Connect, Kayak) : ces sites n'ouvrent pas leur inventaire. Pour l'hôtel, il faudrait réserver via LiteAPI (`/rates/prebook` puis `/rates/book`), ce qui ferait de nous le vendeur (paiement, service client).
- Les trains SNCF en production tant que Trainline bloque les IP serveur.
- Les vols en temps réel sans accès partenaire Travelpayouts.

Pour ces cas, la ligne « Disponibilité à confirmer sur … » prévient le voyageur.
