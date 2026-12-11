# Installation & scripts

[← Sommaire](../README.md)

## Installation

```bash
npm install
cp .env.example .env      # puis remplir les clés (voir environment.md)
npm run dev               # http://localhost:3000
```

## Scripts (`package.json`)

| Script | Rôle |
|---|---|
| `npm run dev` | serveur de développement Next |
| `npm run build` | build de production |
| `npm run start` | serveur de production |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run test` / `test:watch` | Vitest |
| `npm run test:coverage` | Vitest + couverture (`coverage/`) |
| `npm run test:e2e` | Playwright (`E2E_PROD=1` : contre `next start`, après un `next build`) |
| `npm run admin -- grant <e-mail>` | donne le rôle admin (crée le compte s'il n'existe pas) ; aussi `revoke <e-mail>` et `list`, voir [Administration](../features/admin.md) |

## Maintenance des dépendances

- Versions corrigées : Next.js `16.4.6` (avec `eslint-config-next` aligné ; 16.0.0 à 16.4.4 sont touchées par plusieurs avis de sécurité et `next build` refuse de finir) et Vitest `4.1.12` (Vite `8.3.5`). Le lockfile inclut les correctifs des dépendances transitives signalées par `npm audit`.
- Pas de Dependabot version updates (`.github/dependabot.yml` supprimé : son check restait bloqué en `pending` sur les PR). Les mises à jour de dépendances se font à la main.
- Utiliser `npm ci` pour reproduire les versions du lockfile, puis `npm audit` pour vérifier les vulnérabilités connues.
- Si npm 10 échoue avec `Cannot read properties of null (reading 'edgesOut')`, lancer `npx --yes npm@11 audit fix` (ou `npx --yes npm@11 install`), puis vérifier le build, les tests et le lint.
- Toujours régénérer le lockfile avec npm 11 : npm 10 supprime les champs `libc` des paquets natifs (sharp, tailwind, next-swc).

## Déploiement (Vercel)

- Reporter **toutes** les [variables d'environnement](./environment.md) dans les settings Vercel — le `.env` local n'est pas déployé.
- Mettre `NEXT_PUBLIC_SITE_URL` sur l'URL de production (elle construit le lien du bundle dans l'email et toutes les URL du référencement : canonical, sitemap, Open Graph, `llms.txt` ; le lien affiché dans la popup utilise `window.location.origin` et est donc correct automatiquement). Puis déclarer `/sitemap.xml` dans Google Search Console et Bing Webmaster Tools (voir [../features/seo.md](../features/seo.md)).
- Emailing : voir [../features/save-and-email.md](../features/save-and-email.md) pour l'activation Brevo.
- Audience : activer Web Analytics dans le projet Vercel, déployer puis visiter le site pour commencer à collecter les pages vues. Le composant est déjà intégré au layout racine via `@vercel/analytics/next`. Si aucune donnée n'apparaît après 30 secondes, vérifier les bloqueurs de contenu et naviguer entre les pages du site.
