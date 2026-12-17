# Architecture — Routing & URLs

[← Sommaire](../README.md)

Sur les pages avec UUID, le segment de l’URL détermine la prop `step` de `BundleBuilder`.

## Pages

- `src/app/page.tsx` → `/` → `HomeClient` (sans uuid). Accepte un lien d'événement `/?evenement=…&lat=…&lng=…` (page Événements) : l'événement est présélectionné puis l'URL revient à `/` (voir [../features/news-and-events.md](../features/news-and-events.md)).
- `src/app/evenements/page.tsx` → `/evenements` (serveur, régénéré toutes les 6 h) ; `src/app/actualites/page.tsx` → `/actualites` ; `src/app/actualites/[slug]/page.tsx` → `/actualites/{slug}` (statique, slug inconnu → 404). Ces routes statiques passent avant `[uuid]`.
- `src/app/[uuid]/[[...step]]/page.tsx` → `/{uuid}/{segment?}` (catch-all optionnel) ; un `uuid` mal formé (`isUuid`, `src/utils/uuid.ts`) → `notFound()` :
  - vide → `home` (modifier la recherche d'un bundle existant)
  - `voyage` → `trip`
  - `reserver` → `book`
  - anciens segments, redirigés (307) pour que les liens déjà partagés marchent : `hotels`, `routes-outbound`, `routes-return` → `voyage` ; `bundle` → `reserver`
  - autre → `notFound()`
  - `params` est `await`é (params asynchrones Next 16).

- `src/app/connexion/page.tsx` → connexion, inscription (`?mode=inscription`) et mot de passe oublié (`?mode=oubli`). `src/app/inscription/finaliser/page.tsx` → pseudo + mot de passe après le lien d'inscription (`?jeton=&email=`). `src/app/connexion/nouveau-mot-de-passe/page.tsx` → nouveau mot de passe (`?jeton=`). `src/app/compte/page.tsx` → « Mon compte ». `src/app/connexion/confirmer/page.tsx` → redirige les anciens liens vers l'inscription. Toutes en `noindex`.
- `src/app/confidentialite/page.tsx` et `src/app/cookies/page.tsx` → pages légales. Segments statiques, prioritaires sur `[uuid]`.
- `src/proxy.ts` (convention Next 16, ex-`middleware`) → retire les en-têtes privés sur `/ingest`, redirige en `308` les URL avec slash final (sauf `/` et `/ingest`, nécessaires à PostHog) vers leur forme sans slash, puis rafraîchit le cookie de session Supabase quand un cookie `be-session` est présent. Aucune redirection d'authentification : le compte est facultatif.
- Ancre `/#mes-voyages` → section « Mes voyages » de l'accueil (visible une fois connecté).

## Étapes (`src/types/step.ts`, `STEPS`)

| id | label | segment |
|---|---|---|
| `home` | Recherche | (aucun) |
| `trip` | Ton voyage | `voyage` |
| `book` | Réserver | `reserver` |

## Navigation

`go(step)` dans `useBundlePersistence` met l'état en cache (`writeTripCache`), sauvegarde le snapshot en arrière-plan puis fait `router.push(pathFor(step))` → chaque changement d'étape est un changement de route : `BundleBuilder` est démonté/remonté et se réhydrate depuis le cache mémoire (sinon depuis Supabase).

Sur `/`, `HomeClient` crée l’UUID au clic sur « Voir mon voyage » (`createBundle`), remplit le cache et ouvre `/{id}/voyage`. Sur `/{uuid}`, le même bouton appelle `go("trip")` et garde l’UUID existant.

## Progression

Plus de gating par étape : « Ton voyage » est toujours complet (choix automatiques). L'indicateur `StepsInline` (`components/trip/Steps.tsx`, dans la barre `StepBar` en haut de Ton voyage et Réserver) ne rend cliquables que les étapes passées. Si l'on ouvre `voyage` ou `reserver` sans départ ni événement, la page propose de commencer une recherche.
