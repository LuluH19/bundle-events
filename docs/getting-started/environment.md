# Variables d'environnement

[← Sommaire](../README.md)

| Variable | Utilisée dans | Rôle |
|---|---|---|
| `SNCF_API_KEY` | `config/sncf.ts` | API SNCF (gares, trajets trains, géométrie, accès urbains) |
| `TRAVEL_PAYOUTS_API_KEY` | `config/travelpayouts.ts` | Prix des vols (Aviasales) |
| `LITEAPI_KEY` | `config/liteapi.ts` | Recherche d'hôtels (fallback sandbox codé en dur) |
| `NEXT_PUBLIC_MAPBOX_TOKEN` | `config/mapbox.ts`, `lib/map-engine.ts` | Recherche de lieux, itinéraires (Mapbox Directions), geocoding et carte de secours |
| `TICKETMASTER_API_KEY` | `config/events.ts` | Événements Ticketmaster (serveur uniquement). Sans clé, la recherche passe à OpenAgenda |
| `SUPABASE_URL` | `config/supabase.ts` (serveur uniquement) | URL du projet. Repli sur `NEXT_PUBLIC_SUPABASE_URL`, lue seulement côté serveur |
| `SUPABASE_ANON_KEY` | `config/supabase.ts` (serveur uniquement) | Clé anon, utilisée seulement par nos routes pour la session de connexion. Repli sur `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Sans elle, le bouton « Se connecter » est masqué |
| `SUPABASE_SERVICE_ROLE_KEY` | `config/supabase.ts` | Clé service-role **serveur uniquement** |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | `config/google-auth.ts` (serveur uniquement) | Optionnel. Client OAuth de « Continuer avec Google ». Sans l'une des deux, le bouton est masqué |
| `NEXT_PUBLIC_SITE_URL` | `config/supabase.ts`, `config/site.ts` | Base des liens de bundle (email) et de toutes les URL absolues du référencement (canonical, sitemap, Open Graph, JSON-LD, `llms.txt`). Sans elle, `config/site.ts` prend `VERCEL_PROJECT_PRODUCTION_URL` (fournie par Vercel), puis `http://localhost:3000`. Voir [../features/seo.md](../features/seo.md) |
| `POSTHOG_PROJECT_TOKEN` | `next.config.ts`, `instrumentation-client.ts`, `lib/posthog-logs.ts` | Token public du projet PostHog (pas une clé API personnelle) |
| `POSTHOG_HOST` | `next.config.ts`, `instrumentation-client.ts`, `lib/posthog-logs.ts` | Hôte d'ingestion du projet PostHog : `https://eu.i.posthog.com` ou `https://us.i.posthog.com` selon la région. Sert de destination au reverse proxy `/ingest` (`next.config.ts`) |
| `GTM_ID` | `next.config.ts`, `lib/gtm.ts` | Optionnel. Identifiant du conteneur Google Tag Manager (`GTM-…`) qui charge GA4, seulement après accord dans le bandeau cookies. Intégré au bundle navigateur au build par `next.config.ts` (`env`), comme PostHog : il est donc public, ce qui est normal pour un ID GTM. Vide = pas de GTM. À laisser vide en local pour ne pas fausser les stats |
| `TRAINLINE_LIVE_PRICES` | `config/prices.ts` | Optionnel. `true` pour interroger Trainline `journey-search` avant les grilles SNCF dans `/api/prices/train`. Désactivé par défaut : DataDome renvoie 403 aux IP serveur (Vercel) |
| `BREVO_API_KEY` | `lib/email.ts` | Envoi email via Brevo |
| `EMAIL_FROM` / `EMAIL_FROM_NAME` | `lib/email.ts` | Expéditeur (`Nom <email>` ou email brut). Défaut `Bundle Events <noreply@bundleevent.me>` |
| `NEXT_PUBLIC_CONTACT_EMAIL` | `config/legal.ts` | Optionnel. Adresse de contact affichée sur les pages légales, `contact@bundleevent.me` par défaut |
| `API_DAILY_LIMIT_SNCF_TRANSIT` | `config/api-cache.ts` | Quota journalier facultatif propre aux accès urbains. Les deux compteurs utilisent la même clé chez SNCF : chaque appel urbain compte aussi dans `API_DAILY_LIMIT_SNCF`, et les accès urbains s’arrêtent à 80 % de cette limite pour laisser de la marge aux trains et à l’interdiction des vols courts (`sharedQuotas`). |
| `API_DAILY_LIMIT_SNCF` / `_LITEAPI` / `_TRAVELPAYOUTS` / `_OVERPASS` / `_TICKETMASTER` / `_OPENAGENDA` / `_OPENDATA_IDF` / `_MAPBOX` / `_NOMINATIM` | `config/api-cache.ts` | Optionnels. Nombre max d'appels réels par jour (UTC) au fournisseur ; au-delà, seul le cache ou le repli répond. Vide = illimité (les appels restent comptés dans `api_usage`). `_MAPBOX` ne compte que la recherche de lieux côté serveur |
| `BUNDLES_DAILY_CREATE_LIMIT` | `config/bundles.ts` | Optionnel. Nombre max de bundles créés par jour (UTC) sur tout le site, 5000 par défaut. Au-delà, `POST /api/bundles` renvoie 429 |
| `BUNDLES_DAILY_EMAIL_LIMIT` | `config/bundles.ts` | Optionnel. Nombre max d'e-mails de partage envoyés par jour (UTC) sur tout le site, 150 par défaut. Au-delà, 429 |
| `BREVO_SMTP_KEY` | `.env` uniquement | Non utilisée dans le code |

`.env.example` liste : `SNCF_API_KEY, TRAVEL_PAYOUTS_API_KEY, NEXT_PUBLIC_MAPBOX_TOKEN, LITEAPI_KEY, TICKETMASTER_API_KEY, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, NEXT_PUBLIC_CONTACT_EMAIL, NEXT_PUBLIC_SITE_URL, POSTHOG_PROJECT_TOKEN, POSTHOG_HOST, GTM_ID, TRAINLINE_LIVE_PRICES, API_DAILY_LIMIT_*, BUNDLES_DAILY_CREATE_LIMIT, BUNDLES_DAILY_EMAIL_LIMIT`.

**PostHog** : renseigner les deux variables dans `.env.local` et dans Vercel, puis reconstruire/redéployer (`next.config.ts` les intègre au bundle navigateur lors du build via `env`, elles restent donc publiques malgré l'absence du préfixe `NEXT_PUBLIC_`). Sans token ou sans hôte, PostHog ne s'initialise pas. Pour tester, visiter le site puis naviguer entre les étapes et vérifier les événements `$pageview` dans PostHog. Utiliser un projet distinct pour les tests locaux si nécessaire.

**Connexion** : le fournisseur **Email** doit rester activé dans le dashboard (Authentication). Aucun gabarit ni Redirect URL à configurer : nos routes génèrent le lien et l'e-mail part par Brevo. Voir [../features/account.md](../features/account.md).

### Connexion avec Google

1. [Google Cloud Console](https://console.cloud.google.com/auth/clients) : configurer l'écran de consentement (externe, portées `openid`, `email`, `profile`), puis créer un client OAuth « Application Web » avec ces URI de redirection : `https://bundleevent.me/api/auth/google/callback` et `http://localhost:3000/api/auth/google/callback`. Si le site répond aussi sur `www`, ajouter cette adresse.
2. Supabase → Authentication → Providers → **Google** : activer et coller le même ID client et son secret. Laisser « Skip nonce checks » désactivé.
3. Renseigner `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET` dans `.env.local` et dans Vercel (production seulement), puis redéployer.
4. Publier l'application dans Google (« In production »), sinon seuls les comptes de test peuvent se connecter.

Les previews Vercel changent d'adresse à chaque branche et Google n'accepte que des URI exactes : y laisser les deux variables vides.

**Sécurité** : aucune variable de la base ne doit avoir le préfixe `NEXT_PUBLIC_` (elle partirait dans le JavaScript du navigateur). `config/supabase.ts` est `server-only` et un test bloque tout import côté client. Tout accès à la base passe par des Route Handlers serveur.
