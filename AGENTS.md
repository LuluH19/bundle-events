<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

> Full project documentation lives in [`docs/`](./docs/README.md) (one file per topic: architecture, api, database, design, …). Keep it in sync with every behaviour/structure/API/env change.

## Technology Stack
- Next.js
- React
- TypeScript
- Tailwind CSS

## APIs
- Mapbox
- MapLibre + OpenFreeMap
- API Adresse (Géoplateforme)
- Liteapi
- OSRM
- Overpass
- SNCF
- Travel payouts
- Open railway routing
- Ticketmaster
- OpenAgenda
- GTFS FlixBus / BlaBlaCar Bus


## File Structure

````
src/
├── adapters/          # For mapping external API payloads to internal data types
├── app/               # Routing Layer
│   └── api/           # Next.js Route Handlers
├── components/        # UI Presentation Layer
├── config/            # API configurations
├── hooks/             # Custom React Hooks
├── lib/               # 3rd-party clients
├── services/          # Data Fetching Layer
├── styles/            # Styling
├── types/             # TypeScript definitions
└── utils/             # Logic Layer
    ├── algorithms/    # Pure math and logic functions
    └── constants/     # Static datasets
````
## Agent skills

The team skills live in the bundle-events-skills repo (`./install.sh claude`, `codex`, `cursor` or `gemini` there). Pick the skill yourself from the request: the user does not have to name it. Read its SKILL.md before you start. If a skill below is not installed, say so and carry on without it.

- New feature, or an issue to take all the way to a PR: `bundle-orchestrate`. It is too heavy for a question, a docs change or a small fix; use the area skill instead.
- Area skills, by symptom or change:
  - fare, hotel subtotal or trip total that disagrees: `bundle-fare-check`
  - missing transport mode, wrong duration, flight to ban: `bundle-transport-routing`
  - hotels missing, unpriced, far or wrongly picked: `bundle-hotels`
  - event or venue missing, duplicated or badly ranked: `bundle-event-search`
  - dates, times, same-day trips, arrive-by or leave-after: `bundle-trip-dates`
  - blank map, missing route line, wrong framing: `bundle-map-rendering`
  - wrong "Réserver" link: `bundle-booking-links`
  - share email or share link: `bundle-share-email`
  - what a trip stores, reloading or sharing a UUID link: `bundle-snapshot-field`
  - tables, columns, functions or policies: `bundle-supabase-migration`
  - provider call and cache: `bundle-api-cache`; new provider: `bundle-new-provider`
  - API route timeouts, input checks, rate limits: `bundle-route-guard`
  - screen, component or wording: `bundle-ui`; PostHog event: `bundle-analytics-event`
  - works locally but not on Vercel: `bundle-env-check`
  - Playwright test: `bundle-e2e-flow`
  - news article for the site: `bundle-news`
- Before opening or reviewing any PR: `bundle-security`. Review: `bundle-review`, or `bundle-council` for several models.
- Open a PR: `bundle-pr`. Watch it until it is ready: `bundle-babysit-pr`.
- Release from `dev` to `main`: `bundle-release`. Tags: `bundle-tags`.
- In this repo, these skills win over generic ones with the same purpose, such as `council` or `babysit-pr`.
