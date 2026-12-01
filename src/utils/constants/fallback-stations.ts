import type { StationData } from "@/src/types";

/**
 * Main French stations (the `MAIN_STATION_UICS` set) as the SNCF API lists them: Navitia
 * `stop_areas` ids, names and coordinates of December 2026 (since late 2026 the ids no longer
 * carry the UIC code, and `stop_area:SNCF:<uic>` is rejected). Orléans is left out: the `sncf`
 * coverage has no rail stop area for it. `/api/stations` answers with this list when the SNCF
 * API fails and no cached copy exists, so the train option stays on offer (issue #153).
 */
const ROWS: [name: string, id: string, lat: number, lng: number][] = [
  ["Aix-en-Provence TGV", "stop_area:SNC:FR::LMU:7dfc7a50-cb0a-11e8-8bfa-f784c1c7c611:", 43.45524, 5.31753],
  ["Amiens", "stop_area:SNC:FR::LMU:a71d0ad0-cb0a-11e8-8bfa-f784c1c7c611:", 49.89058, 2.30828],
  ["Angers Saint-Laud", "stop_area:SNC:FR::LMU:706ca540-cb0a-11e8-8bfa-f784c1c7c611:", 47.46465, -0.55677],
  ["Annecy", "stop_area:SNC:FR::LMU:66193680-cb0a-11e8-8bfa-f784c1c7c611:", 45.90205, 6.12183],
  ["Avignon Centre", "stop_area:SNC:FR::LMU:62a174e0-cb0a-11e8-8bfa-f784c1c7c611:", 43.94192, 4.80527],
  ["Avignon TGV", "stop_area:SNC:FR::LMU:7dff1260-cb0a-11e8-8bfa-f784c1c7c611:", 43.92194, 4.78614],
  ["Aéroport Charles de Gaulle 2 TGV", "stop_area:SNC:FR::LMO:aae2c560-cb0a-11e8-8bfa-f784c1c7c611:", 49.00362, 2.57081],
  ["Besançon Viotte", "stop_area:SNC:FR::LMU:62bdfd90-cb0a-11e8-8bfa-f784c1c7c611:", 47.24705, 6.02194],
  ["Bordeaux Saint-Jean", "stop_area:SNC:FR::LMU:730a5a90-cb0a-11e8-8bfa-f784c1c7c611:", 44.82587, -0.5567],
  ["Brest", "stop_area:SNC:FR::LMU:a829e6f0-cb0a-11e8-8bfa-f784c1c7c611:", 48.38762, -4.48031],
  ["Caen", "stop_area:SNC:FR::LMU:92e71790-cb0a-11e8-8bfa-f784c1c7c611:", 49.17635, -0.34761],
  ["Chambéry - Challes-les-Eaux", "stop_area:SNC:FR::LMU:6a3b9000-cb0a-11e8-8bfa-f784c1c7c611:", 45.5713, 5.91955],
  ["Clermont-Ferrand", "stop_area:SNC:FR::LMU:8779ad50-cb0a-11e8-8bfa-f784c1c7c611:", 45.77895, 3.10054],
  ["Dijon", "stop_area:SNC:FR::LMU:93754dd0-cb0a-11e8-8bfa-f784c1c7c611:", 47.32341, 5.02726],
  ["Gare de Lyon", "stop_area:IDFM:73626", 48.84457, 2.37515],
  ["Grenoble", "stop_area:SNC:FR::LMO:6ce82120-5c1a-11ec-b0c0-b5d8f52b4a40:", 45.19149, 5.71455],
  ["La Rochelle", "stop_area:SNC:FR::LMU:77d8f9a0-cb0a-11e8-8bfa-f784c1c7c611:", 46.1527, -1.14585],
  ["Le Havre", "stop_area:SNC:FR::LMU:72e19ce0-cb0a-11e8-8bfa-f784c1c7c611:", 49.49262, 0.12464],
  ["Le Mans", "stop_area:SNC:FR::LMU:8ef85130-cb0a-11e8-8bfa-f784c1c7c611:", 47.99562, 0.19261],
  ["Lille Europe", "stop_area:SNC:FR::LMO:e10cc9b0-84ed-11ec-a3ea-15fe8ae13b86:", 50.6394, 3.07572],
  ["Lille Flandres", "stop_area:SNC:FR::LMU:77c5bfc0-cb0a-11e8-8bfa-f784c1c7c611:", 50.63658, 3.06987],
  ["Limoges Bénédictins", "stop_area:SNC:FR::LMU:6a1124a0-cb0a-11e8-8bfa-f784c1c7c611:", 45.83621, 1.26742],
  ["Lyon Part Dieu", "stop_area:SNC:FR::LMU:6af3bc70-cb0a-11e8-8bfa-f784c1c7c611:", 45.7606, 4.85941],
  ["Lyon Perrache", "stop_area:SNC:FR::LMU:8d3fa4b0-cb0a-11e8-8bfa-f784c1c7c611:", 45.74851, 4.82578],
  ["Lyon Saint-Exupéry TGV", "stop_area:SNC:FR::LMO:653d0750-cb0a-11e8-8bfa-f784c1c7c611:", 45.72111, 5.07497],
  ["Marne-la-Vallée - Chessy", "stop_area:IDFM:68385", 48.86856, 2.78334],
  ["Marseille Saint-Charles", "stop_area:SNC:FR::LMU:8d630b30-cb0a-11e8-8bfa-f784c1c7c611:", 43.30267, 5.38041],
  ["Massy TGV", "stop_area:SNC:FR::LMO:93375a70-cb0a-11e8-8bfa-f784c1c7c611:", 48.72576, 2.26125],
  ["Metz", "stop_area:SNC:FR::LMU:67f856c0-cb0a-11e8-8bfa-f784c1c7c611:", 49.10947, 6.17705],
  ["Montpellier Saint-Roch", "stop_area:SNC:FR::LMU:61c65720-cb0a-11e8-8bfa-f784c1c7c611:", 43.60474, 3.88067],
  ["Montpellier Sud de France", "stop_area:SNC:FR::LMO:088d68e0-dfc4-11e9-b6b4-bd729ab025b9:", 43.59515, 3.92401],
  ["Mulhouse", "stop_area:SNC:FR::LMU:aff85880-cb0a-11e8-8bfa-f784c1c7c611:", 47.74269, 7.34316],
  ["Nancy", "stop_area:SNC:FR::LMU:a1c84bd0-cb0a-11e8-8bfa-f784c1c7c611:", 48.68986, 6.17458],
  ["Nantes", "stop_area:SNC:FR::LMU:9841ca00-cb0a-11e8-8bfa-f784c1c7c611:", 47.21749, -1.54208],
  ["Nice-Ville", "stop_area:SNC:FR::LMU:6c1a3b10-cb0a-11e8-8bfa-f784c1c7c611:", 43.70456, 7.2619],
  ["Nîmes Centre", "stop_area:SNC:FR::LMU:6432ea50-cb0a-11e8-8bfa-f784c1c7c611:", 43.83231, 4.36587],
  ["Paris Austerlitz", "stop_area:SNC:FR::LMU:9558b3d0-cb0a-11e8-8bfa-f784c1c7c611:", 48.84228, 2.36489],
  ["Paris Est", "stop_area:SNC:FR::LMU:6cbbab30-cb0a-11e8-8bfa-f784c1c7c611:", 48.87674, 2.35842],
  ["Paris Gare du Nord", "stop_area:SNC:FR::LMU:ab071640-cb0a-11e8-8bfa-f784c1c7c611:", 48.88014, 2.35485],
  ["Paris Montparnasse Hall 1 - 2", "stop_area:SNC:FR::LMU:95203eb0-cb0a-11e8-8bfa-f784c1c7c611:", 48.84117, 2.32051],
  ["Paris Saint-Lazare", "stop_area:SNC:FR::LMO:952dd340-cb0a-11e8-8bfa-f784c1c7c611:", 48.87624, 2.32533],
  ["Perpignan", "stop_area:SNC:FR::LMU:64dc97d0-cb0a-11e8-8bfa-f784c1c7c611:", 42.6961, 2.87935],
  ["Poitiers", "stop_area:SNC:FR::LMU:79b72f80-cb0a-11e8-8bfa-f784c1c7c611:", 46.58223, 0.33314],
  ["Reims", "stop_area:SNC:FR::LMU:8ba8ff20-cb0a-11e8-8bfa-f784c1c7c611:", 49.2596, 4.02392],
  ["Rennes", "stop_area:SNC:FR::LMU:7bdfb4d0-cb0a-11e8-8bfa-f784c1c7c611:", 48.10352, -1.67274],
  ["Rouen Rive Droite", "stop_area:SNC:FR::LMU:7ca48b70-cb0a-11e8-8bfa-f784c1c7c611:", 49.44866, 1.0941],
  ["Saint-Pierre-des-Corps", "stop_area:SNC:FR::LMU:95365ec0-cb0a-11e8-8bfa-f784c1c7c611:", 47.38614, 0.72354],
  ["Strasbourg", "stop_area:SNC:FR::LMU:6a30e1a0-cb0a-11e8-8bfa-f784c1c7c611:", 48.58511, 7.73388],
  ["Toulon", "stop_area:SNC:FR::LMO:6c3b57a0-cb0a-11e8-8bfa-f784c1c7c611:", 43.12835, 5.9294],
  ["Toulouse Matabiau", "stop_area:SNC:FR::LMU:7429fb60-cb0a-11e8-8bfa-f784c1c7c611:", 43.61121, 1.45362],
  ["Tours", "stop_area:SNC:FR::LMU:6f43b5a0-cb0a-11e8-8bfa-f784c1c7c611:", 47.38987, 0.69283],
  ["Valence Ville", "stop_area:SNC:FR::LMU:63c1b1f0-cb0a-11e8-8bfa-f784c1c7c611:", 44.92808, 4.89329],
];

export const FALLBACK_STATIONS: StationData[] = ROWS.map(([name, id, lat, lng]) => ({ id, name, sncfId: id, coords: { lat, lng } }));

