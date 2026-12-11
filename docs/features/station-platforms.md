# Station Platforms & Exits (*Voies et sorties en gare*)

## Feasibility Study: Free Data Sources

| Source | Cost & Auth | Data Provided | Availability & Limitations |
| :--- | :--- | :--- | :--- |
| **SNCF Navitia API** (`/coverage/sncf/journeys`) | Free (5,000 req/day, `SNCF_API_KEY`) | `stop_point.platform_code` on `from`, `to`, and `stop_date_times` of each `public_transport` section | Already integrated (`data_freshness=realtime`). Populated when SNCF publishes the platform (some TER/RER/Transilien & near-term departures). For TGV/Intercités, SNCF operationally assigns platforms ~20 min before departure, so future trips cannot show them in advance. |
| **SNCF Open Data** (`data.sncf.com` — GTFS-RT / SIRI Lite) | Free (Open Licence) | Real-time departures, delays, and platforms by UIC code | Only covers immediate real-time (same-day / ~H-1), not future event-planning dates. |
| **OpenStreetMap / Overpass** | Free (ODbL) | Static named station exits (`railway=subway_entrance`, `entrance=exit\|main`) | Available in advance for any date! Best coverage in major cities; cannot link to a specific train platform, but can recommend the named exit closest to the next destination. |

## Implementation

### Platforms (*voies*) via SNCF Navitia
1. **Extraction (`src/utils/sncf-display.ts` & `src/app/api/trains/search/route.ts`)**:
   - `sncfPlatform(section, "from" | "to")` reads `section[side]?.stop_point?.platform_code` and falls back to the first/last `section.stop_date_times` entry's `stop_point?.platform_code`.
   - Populates optional `departurePlatform` and `arrivalPlatform` on `TrainDetail`.
2. **Propagation (`src/utils/algorithms/timed-segments.ts` & `src/utils/bundle-validation.ts`)**:
   - `resolveTimedSegments` copies `departurePlatform` and `arrivalPlatform` onto each train `RouteSegment`.
   - `bundle-validation.ts` accepts optional `departurePlatform` and `arrivalPlatform` in saved bundle snapshots.
3. **UI Display (`src/components/trip/Leg.tsx` & `src/components/views/BookView.tsx`)**:
   - `formatTransferPlatforms(arrivalPlatform, departurePlatform)` formats transfer guidance (`Arrivée voie X → Départ voie Y`, or only the known side).
   - Displayed on transfer banners (`Changement à …` / `Correspondance …`) and as a `Voie X` pill on train segments whenever available.

### Recommended Exits (*sorties*) via Overpass
1. **Selection (`src/utils/station-exit.ts`)**:
   - `formatStationExit` formats OSM `ref` and `name` tags (e.g., `Sortie 2 – Rue de Bercy`).
   - `pickNearestExit` picks the named exit closest to the next leg's destination coordinates.
2. **API Route (`src/app/api/stations/exit/route.ts`)**:
   - `GET /api/stations/exit?lat=...&lng=...&toLat=...&toLng=...` queries Overpass mirrors (`overpassConfig.mirrors`) for named exits within 250m and caches results for 7 days (`apiCacheConfig.policies.stations`).
3. **UI Display (`src/components/trip/Leg.tsx`)**:
   - `StationExitBadge` fetches `/api/stations/exit` on train transfers when station coordinates are available and displays `Sortie conseillée : <label>` on the transfer banner.
