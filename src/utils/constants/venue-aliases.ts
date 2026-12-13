import { normalizeName } from "@/src/utils/algorithms/venue-dedupe";

/**
 * Colloquial names, historical naming-rights titles, and abbreviations for major
 * French venues, mapped to their canonical name.
 *
 * Keys MUST match `normalizeAliasKey` (lowercase, accents/dots removed, single spaces).
 */
export const VENUE_ALIASES: Readonly<Record<string, string>> = {
  // Accor Arena (Paris 12e)
  bercy: "Accor Arena",
  "paris bercy": "Accor Arena",
  "bercy arena": "Accor Arena",
  "accor arena bercy": "Accor Arena",
  "accorhotels arena": "Accor Arena",
  "accor hotels arena": "Accor Arena",
  popb: "Accor Arena",
  "palais omnisports de paris bercy": "Accor Arena",
  "palais omnisports bercy": "Accor Arena",

  // Paris La Défense Arena (Nanterre)
  "u arena": "Paris La Défense Arena",
  uarena: "Paris La Défense Arena",
  "la defense arena": "Paris La Défense Arena",
  "defense arena": "Paris La Défense Arena",
  "arena la defense": "Paris La Défense Arena",
  "arena nanterre": "Paris La Défense Arena",

  // Stade de France (Saint-Denis)
  sdf: "Stade de France",
  "stade france": "Stade de France",

  // Stade Vélodrome (Marseille)
  velodrome: "Stade Vélodrome",
  "le velodrome": "Stade Vélodrome",
  "stade vel": "Stade Vélodrome",

  // Groupama Stadium (Décines-Charpieu / Lyon)
  "parc ol": "Groupama Stadium",
  "stade des lumieres": "Groupama Stadium",
  "stade ol": "Groupama Stadium",
  "stade de lyon": "Groupama Stadium",

  // LDLC Arena (Décines-Charpieu / Lyon)
  "ol arena": "LDLC Arena",
  "arena lyon": "LDLC Arena",

  // Decathlon Arena – Stade Pierre-Mauroy (Villeneuve-d'Ascq / Lille)
  "pierre mauroy": "Stade Pierre-Mauroy",
  "grand stade lille": "Stade Pierre-Mauroy",
  "grand stade de lille": "Stade Pierre-Mauroy",
  "decathlon arena": "Stade Pierre-Mauroy",

  // Adidas Arena (Paris 18e)
  "arena porte de la chapelle": "Adidas Arena",
  "porte de la chapelle arena": "Adidas Arena",

  // Arkéa Arena (Floirac / Bordeaux)
  "bordeaux metropole arena": "Arkéa Arena",
  "arena bordeaux": "Arkéa Arena",
  "arena floirac": "Arkéa Arena",

  // Sud de France Arena (Pérols / Montpellier)
  "park suites arena": "Sud de France Arena",
  "park and suites arena": "Sud de France Arena",
  "arena montpellier": "Sud de France Arena",

  // Matmut Atlantique (Bordeaux)
  "nouveau stade de bordeaux": "Matmut Atlantique",
  "stade atlantique": "Matmut Atlantique",

  // Allianz Riviera (Nice)
  "stade de nice": "Allianz Riviera",

  // Parc des Princes (Paris)
  pdp: "Parc des Princes",

  // Dôme de Paris – Palais des Sports (Paris 15e)
  "palais des sports de paris": "Dôme de Paris",
  "palais des sports paris": "Dôme de Paris",

  // La Seine Musicale (Boulogne-Billancourt)
  "ile seguin": "La Seine Musicale",

  // Halle Tony Garnier (Lyon)
  "tony garnier": "Halle Tony Garnier",

  // Stade Bollaert-Delelis (Lens)
  bollaert: "Stade Bollaert-Delelis",

  // Stade Geoffroy-Guichard (Saint-Étienne)
  "le chaudron": "Stade Geoffroy-Guichard",
  "geoffroy guichard": "Stade Geoffroy-Guichard",

  // Stade de la Beaujoire (Nantes)
  beaujoire: "Stade de la Beaujoire",
  "la beaujoire": "Stade de la Beaujoire",

  // Roazhon Park (Rennes)
  "stade de la route de lorient": "Roazhon Park",
  "route de lorient": "Roazhon Park",

  // Paris Expo Porte de Versailles
  "porte de versailles": "Paris Expo Porte de Versailles",
};

/** Normalises a user query for alias lookup (strips accents, case, punctuation, and acronym dots). */
export function normalizeAliasKey(query: string): string {
  return normalizeName(query.replace(/\./g, ""));
}

/**
 * Resolves a known French venue nickname, acronym, or former name to its canonical name.
 * Returns `null` when the query is not a known alias.
 */
export function resolveVenueAlias(query: string): string | null {
  const key = normalizeAliasKey(query);
  if (!key) return null;
  return Object.hasOwn(VENUE_ALIASES, key) ? VENUE_ALIASES[key] : null;
}
