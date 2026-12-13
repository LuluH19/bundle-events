# Architecture — Vue d'ensemble

[← Sommaire](../README.md)

## Couches

```
src/
├── adapters/   # mapping payload API externe → types internes
├── app/        # routing Next.js (pages + api/ route handlers)
├── components/ # présentation (UI)
│   ├── views/  # écrans : HomeView, TripView, BookView
│   ├── trip/   # briques des écrans voyage/réserver (panneaux, étapes, carte)
│   └── layout/ # Header
├── config/     # configurations d'APIs + variables d'env
├── lib/        # clients tiers (supabase, email)
├── services/   # couche de récupération de données (appelée par le client)
├── styles/     # thème + globals (Tailwind v4)
├── types/      # définitions TypeScript (barrel dans index.ts)
└── utils/      # logique
    ├── algorithms/ # math/logique pure (routing, geodesic)
    └── constants/  # datasets statiques (airports, venues, bus-stations, bus-network)
```

> ⚠️ `AGENTS.md` mentionne `src/hooks/` : **ce dossier n'existe pas**. Aucun hook personnalisé — toute la logique à état vit dans `src/components/BundleBuilder.tsx` avec les hooks React natifs.

## Flux de données

```
BundleBuilder (client)
  → services/*.ts (fetch vers /api/*)
    → app/api/*/route.ts (serveur)
      → adapters/*.ts (mapping)
        → API externe (LiteAPI, SNCF, Mapbox, …)
```

Le composant **`BundleBuilder.tsx`** orchestre les pages de voyage (`/[uuid]/**`) : il détient l'état du voyage, hydrate depuis Supabase, persiste et rend l'étape courante (les vues `TripView`, `BookView`, panneaux et modales sont chargés à la demande). La page d'accueil `/` s'appuie sur **`HomeClient.tsx`** accompagné de composants serveur (`Header`, `HeroBackground`, `Footer`, idées d'événements pré-rendues en ISR 6 h) pour garder un premier chargement léger.

## Mesure d'audience

PostHog est chargé à la demande via import dynamique (`src/lib/consent.ts`) **uniquement lorsque le visiteur a consenti** (démarré dans `src/instrumentation-client.ts` si le cookie est déjà présent, ou au clic dans le bandeau cookies). Les deux [variables PostHog](../getting-started/environment.md) doivent être renseignées pour activer la collecte. Les requêtes passent par le reverse proxy `/ingest` déclaré dans `next.config.ts`. Les pages vues sont capturées au chargement et lors des changements d'historique (navigation App Router), avec l'autocapture, les heatmaps, les dead clicks et les web vitals. L'intégration suit le [guide Next.js de PostHog](https://posthog.com/docs/libraries/next-js), avec les defaults datés `2026-05-30`. Un compte connecté est identifié par son UUID seulement (`identifyUser` / `resetUser`, voir [Identification des utilisateurs](../features/analytics.md#identification-des-utilisateurs)). Les événements métier passent par `captureEvent` / `captureException` (`src/lib/consent.ts`) : voir [Analytics PostHog](../features/analytics.md).

Google Analytics 4 passe par Google Tag Manager (`src/lib/gtm.ts`), démarré par le même `startAnalytics` avec le même accord, si `GTM_ID` est renseignée. Voir [Confidentialité & cookies](../features/privacy-and-cookies.md).

Le layout racine `src/app/layout.tsx` inclut `VercelAnalytics` (`@vercel/analytics/next`) uniquement sur les déploiements Vercel (`process.env.VERCEL`) afin d'éviter un 404 sur `/_vercel/insights/script.js` en local ou en CI.

## Pour aller plus loin

- [Routing & URLs](./routing-and-urls.md) — modèle d'URL, étapes, gating.
- [État & persistance](./state-and-persistence.md) — snapshot, hydratation, sauvegarde.
- [Types](../../src/types/index.ts) — barrel des définitions TypeScript.
