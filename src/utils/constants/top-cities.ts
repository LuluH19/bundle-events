import type { LatLng } from "@/src/types";

export interface TopCity {
  name: string;
  postcode: string;
  coords: LatLng;
}

export const TOP_CITIES: TopCity[] = [
  { name: "Paris", postcode: "75000", coords: { lat: 48.8566, lng: 2.3522 } },
  { name: "Marseille", postcode: "13000", coords: { lat: 43.2965, lng: 5.3698 } },
  { name: "Lyon", postcode: "69000", coords: { lat: 45.764, lng: 4.8357 } },
  { name: "Toulouse", postcode: "31000", coords: { lat: 43.6047, lng: 1.4442 } },
  { name: "Nice", postcode: "06000", coords: { lat: 43.7102, lng: 7.262 } },
  { name: "Nantes", postcode: "44000", coords: { lat: 47.2184, lng: -1.5536 } },
  { name: "Montpellier", postcode: "34000", coords: { lat: 43.6108, lng: 3.8767 } },
  { name: "Strasbourg", postcode: "67000", coords: { lat: 48.5734, lng: 7.7521 } },
  { name: "Bordeaux", postcode: "33000", coords: { lat: 44.8378, lng: -0.5792 } },
  { name: "Lille", postcode: "59000", coords: { lat: 50.6292, lng: 3.0573 } },
  { name: "Rennes", postcode: "35000", coords: { lat: 48.1173, lng: -1.6778 } },
  { name: "Reims", postcode: "51100", coords: { lat: 49.2583, lng: 4.0317 } },
  { name: "Toulon", postcode: "83000", coords: { lat: 43.1242, lng: 5.928 } },
  { name: "Saint-Étienne", postcode: "42000", coords: { lat: 45.4397, lng: 4.3872 } },
  { name: "Le Havre", postcode: "76600", coords: { lat: 49.4944, lng: 0.1079 } },
  { name: "Grenoble", postcode: "38000", coords: { lat: 45.1885, lng: 5.7245 } },
  { name: "Dijon", postcode: "21000", coords: { lat: 47.322, lng: 5.0415 } },
  { name: "Angers", postcode: "49000", coords: { lat: 47.4784, lng: -0.5632 } },
  { name: "Nîmes", postcode: "30000", coords: { lat: 43.8367, lng: 4.3601 } },
  { name: "Clermont-Ferrand", postcode: "63000", coords: { lat: 45.7772, lng: 3.087 } },
  { name: "Le Mans", postcode: "72000", coords: { lat: 48.0061, lng: 0.1996 } },
  { name: "Aix-en-Provence", postcode: "13100", coords: { lat: 43.5297, lng: 5.4474 } },
  { name: "Brest", postcode: "29200", coords: { lat: 48.3904, lng: -4.4861 } },
  { name: "Tours", postcode: "37000", coords: { lat: 47.3941, lng: 0.6848 } },
  { name: "Amiens", postcode: "80000", coords: { lat: 49.8941, lng: 2.2958 } },
  { name: "Limoges", postcode: "87000", coords: { lat: 45.8336, lng: 1.2611 } },
  { name: "Annecy", postcode: "74000", coords: { lat: 45.8992, lng: 6.1294 } },
  { name: "Perpignan", postcode: "66000", coords: { lat: 42.6887, lng: 2.8948 } },
  { name: "Metz", postcode: "57000", coords: { lat: 49.1193, lng: 6.1757 } },
  { name: "Besançon", postcode: "25000", coords: { lat: 47.2378, lng: 6.0241 } },
  { name: "Orléans", postcode: "45000", coords: { lat: 47.903, lng: 1.9093 } },
  { name: "Rouen", postcode: "76000", coords: { lat: 49.4432, lng: 1.0999 } },
  { name: "Mulhouse", postcode: "68100", coords: { lat: 47.7508, lng: 7.3359 } },
  { name: "Caen", postcode: "14000", coords: { lat: 49.1829, lng: -0.3707 } },
  { name: "Nancy", postcode: "54000", coords: { lat: 48.6921, lng: 6.1844 } },
  { name: "Avignon", postcode: "84000", coords: { lat: 43.9493, lng: 4.8055 } },
  { name: "Poitiers", postcode: "86000", coords: { lat: 46.5802, lng: 0.3404 } },
  { name: "La Rochelle", postcode: "17000", coords: { lat: 46.1603, lng: -1.1511 } },
  { name: "Pau", postcode: "64000", coords: { lat: 43.2951, lng: -0.3708 } },
  { name: "Bayonne", postcode: "64100", coords: { lat: 43.4929, lng: -1.4748 } },
  { name: "Cannes", postcode: "06400", coords: { lat: 43.5528, lng: 7.0174 } },
  { name: "Arras", postcode: "62000", coords: { lat: 50.291, lng: 2.7775 } },
  { name: "Belfort", postcode: "90000", coords: { lat: 47.638, lng: 6.8628 } },
  { name: "Carhaix-Plouguer", postcode: "29270", coords: { lat: 48.2757, lng: -3.573 } },
];
