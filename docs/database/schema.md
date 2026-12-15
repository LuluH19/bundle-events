# Base de données — Schéma Supabase

[← Sommaire](../README.md)

Persistance via **Supabase** (PostgreSQL). Tables : **`bundles`**, **`news_articles`** (actualités publiées depuis l'admin), plus **`api_cache`** et **`api_usage`** pour le [cache des APIs](../architecture/api-cache.md). Tout l'accès passe par le **client service-role serveur** (`src/lib/supabase/server.ts` → `getSupabaseAdmin`, mémoïsé), jamais depuis le navigateur.

> `bundles` n'a pas de migration (schéma créé à la main). Le cache des APIs a la sienne : `supabase/migrations/20261112000000_api_cache.sql`, à exécuter une fois dans l'éditeur SQL Supabase. Sans elle, le cache fonctionne en mémoire seule.

## Table `bundles`

| Colonne | Type | Rôle |
|---|---|---|
| `uuid` | uuid | identifiant public (dans l'URL `/{uuid}/...`) |
| `email` | text | email de sauvegarde (nullable) |
| `user_id` | uuid → `auth.users(id)` | compte créateur (nullable, `on delete set null`) |
| `data` | jsonb | `BundleSnapshot`, validé avant écriture (`utils/bundle-validation.ts`, corps ≤ 2 Mo) |
| `created_at` | timestamptz | date de création |
| `updated_at` | timestamptz | date de mise à jour |
| (id interne) | bigint | non exposé |

### Contenu de `data` (`BundleSnapshot`)

```ts
{
  departure: Location | null
  venue: Location | null
  checkin: string
  checkout: string
  roundTrip: boolean
  outboundOption: RouteOption | null
  returnOption: RouteOption | null
  selectedHotel: HotelMapItem | null
  hotelOptIn?: boolean
}
```

Les options contiennent aussi le tracé et les durées des étapes. Pour les transports secondaires, `accessMode` accepte `transit` et chaque ligne peut préciser `localMode`. Ces champs sont facultatifs, sans migration des anciens voyages. Il ne persiste **pas** les codes IATA, IDs de gare SNCF, ni horaires — récupérés en live à l'étape trajets puis abandonnés. Les liens de réservation sont reconstruits à partir des noms/coords + dates ([../features/booking-links.md](../features/booking-links.md)).

## Table `news_articles`

Migration : `supabase/migrations/002_news_articles.sql`. Sans elle, le site n'affiche que les articles en fichier et l'admin affiche un avertissement.

| Colonne | Type | Rôle |
|---|---|---|
| `slug` | text (PK) | adresse de l'article (`/actualites/<slug>`), minuscules, chiffres et tirets, 80 caractères max |
| `data` | jsonb | `NewsArticle` complet, validé par `parseNewsArticle` avant écriture et relu avec le même validateur |
| `published_at` | date | copie de `data.publishedAt`, pour le tri |
| `created_by` / `updated_by` | uuid → `auth.users(id)` | admin auteur de la création / dernière modification (`on delete set null`) |
| `created_at` / `updated_at` | timestamptz | dates techniques |

### Stockage des images : bucket `news-images`

Bucket **public** de Supabase Storage pour les images des actualités, créé par le premier envoi (`lib/news-images.ts`) : 4 Mo par fichier, JPEG, PNG et WebP seulement. Lecture publique par l'URL `…/storage/v1/object/public/news-images/AAAA/MM/<uuid>.<ext>` ; écriture uniquement par la clé service-role, via `POST /api/admin/news/images`.

## Table `api_cache`

| Colonne | Type | Rôle |
|---|---|---|
| `key` | text (PK) | `<fournisseur>:<requête normalisée>`, sans secret |
| `provider` | text | `sncf`, `liteapi`, `travelpayouts`, `overpass` |
| `payload` | jsonb | réponse déjà mappée (types internes) |
| `expires_at` | timestamptz | fin de fraîcheur ; la ligne reste ensuite comme repli périmé |
| `updated_at` | timestamptz | dernière écriture (index, purge) |

`purge_api_cache(interval default '30 days')` supprime les lignes non rafraîchies depuis cet intervalle (à planifier avec pg_cron si disponible).

## Table `api_usage`

| Colonne | Type | Rôle |
|---|---|---|
| `provider` | text | fournisseur |
| `day` | date | jour UTC |
| `calls` | integer | appels réels au fournisseur (hors cache) |

Le compteur `sncf-transit` isole les recherches urbaines de `sncf` (gares et trains). Chaque recherche urbaine incrémente aussi `sncf`, qui mesure donc l’usage total de la clé SNCF. Clé primaire `(provider, day)`. Incrémentée par `increment_api_usage(p_provider)` (renvoie le total du jour), qui sert aussi aux quotas `API_DAILY_LIMIT_*` et au total journalier de créations de bundles (ligne `bundles-create`, `BUNDLES_DAILY_CREATE_LIMIT`) et d'e-mails de partage (ligne `bundle-email`, `BUNDLES_DAILY_EMAIL_LIMIT`). Pour suivre la consommation : `select * from api_usage order by day desc;`.

## Accès & sécurité

- Écriture/lecture uniquement via `/api/bundles/*` ([../api/internal-routes.md](../api/internal-routes.md)).
- **RLS activé sans policy** sur toutes les tables → clés anon/publiques verrouillées ; seule la clé service-role (serveur) lit/écrit. Les deux fonctions ne sont exécutables que par `service_role`.
- `SUPABASE_SERVICE_ROLE_KEY` ne doit jamais porter le préfixe `NEXT_PUBLIC_`.

Cycle de persistance : voir [../architecture/state-and-persistence.md](../architecture/state-and-persistence.md).
