import { describe, expect, it } from "vitest";
import { formatTicketmasterDate, mapTicketmasterEvents } from "@/src/adapters/events/ticketmaster.adapter";
import { mapAddressFeature } from "@/src/adapters/geocoding/geoplateforme.adapter";

describe("Ticketmaster", () => {
  it("formate la date de l'événement en français", () => {
    expect(formatTicketmasterDate("2026-12-12", "20:00:00")).toBe("Samedi 12 décembre, 20h00");
    expect(formatTicketmasterDate("2026-12-12")).toBe("Samedi 12 décembre");
    expect(formatTicketmasterDate(undefined)).toBeUndefined();
  });

  it("transforme un événement en lieu et ignore ceux sans coordonnées", () => {
    const venues = mapTicketmasterEvents([
      {
        id: "1",
        name: "Concert",
        dates: { start: { localDate: "2026-12-12", localTime: "20:00:00" } },
        _embedded: {
          venues: [
            {
              name: "Arkéa Arena",
              address: { line1: "48-50 avenue Jean Alfonséa" },
              postalCode: "33270",
              city: { name: "Floirac" },
              location: { latitude: "44.8379", longitude: "-0.5264" },
            },
          ],
        },
      },
      { id: "2", name: "Sans salle" },
    ]);
    expect(venues).toEqual([
      {
        id: "tm-1",
        name: "Concert",
        address: "Arkéa Arena, 48-50 avenue Jean Alfonséa, 33270 Floirac",
        coords: { lat: 44.8379, lng: -0.5264 },
        city: "Floirac",
        dateLabel: "Samedi 12 décembre, 20h00",
        startDate: "2026-12-12",
        startTime: "20:00",
        endDate: "2026-12-12",
        details: { venueName: "Arkéa Arena" },
      },
    ]);
  });

  const venue = {
    name: "Le Dôme Marseille",
    address: { line1: "48 avenue Saint-Just" },
    postalCode: "13004",
    city: { name: "Marseille" },
    location: { latitude: "43.3158", longitude: "5.4038" },
  };

  it("garde le lieu, la description, l'image, les artistes, l'organisateur, le prix et la billetterie", () => {
    const [v] = mapTicketmasterEvents([
      {
        id: "2",
        name: "Orelsan",
        url: "https://www.ticketmaster.fr/fr/manifestation/orelsan-billet/idmanif/1",
        info: "  Ouverture des portes\n à 18h30.  ",
        images: [
          { ratio: "4_3", url: "https://s1.ticketm.net/dam/a/4_3.jpg", width: 305, height: 225 },
          { ratio: "16_9", url: "https://s1.ticketm.net/dam/a/small_16_9.jpg", width: 640, height: 360 },
          { ratio: "16_9", url: "https://s1.ticketm.net/dam/a/large_16_9.jpg", width: 2048, height: 1152 },
          { ratio: "3_2", url: "http://s1.ticketm.net/dam/a/insecure.jpg", width: 3000, height: 2000 },
        ],
        dates: { start: { localDate: "2026-12-02", localTime: "19:30:00" }, status: { code: "onsale" } },
        promoter: { name: "Live Nation" },
        priceRanges: [{ type: "standard", currency: "EUR", min: 45, max: 89 }],
        _embedded: { venues: [venue], attractions: [{ name: "Orelsan" }, { name: "Première partie" }] },
      },
    ]);
    expect(v.details).toEqual({
      venueName: "Le Dôme Marseille",
      description: "Ouverture des portes à 18h30.",
      image: "https://s1.ticketm.net/dam/a/large_16_9.jpg",
      url: "https://www.ticketmaster.fr/fr/manifestation/orelsan-billet/idmanif/1",
      status: "scheduled",
      performers: ["Orelsan", "Première partie"],
      organizer: "Live Nation",
      price: { min: 45, currency: "EUR" },
    });
  });

  it("prend la description de Ticketmaster France, et info en secours", () => {
    const base = { name: "Exposition", dates: { start: { localDate: "2026-12-02" } }, _embedded: { venues: [venue] } };
    const [both, infoOnly] = mapTicketmasterEvents([
      { ...base, id: "6", description: "  Une exposition\n immersive.  ", info: "Ouverture à 10h." },
      { ...base, id: "7", description: "   ", info: "Ouverture à 10h." },
    ]);
    expect(both.details?.description).toBe("Une exposition immersive.");
    expect(infoOnly.details?.description).toBe("Ouverture à 10h.");
  });

  it("traduit le statut de vente Ticketmaster", () => {
    const codes = ["onsale", "offsale", "cancelled", "canceled", "postponed", "rescheduled", "inconnu"];
    const statuses = mapTicketmasterEvents(
      codes.map((code, i) => ({
        id: String(i),
        name: "Match",
        dates: { start: { localDate: "2026-12-02" }, status: { code } },
        _embedded: { venues: [venue] },
      }))
    ).map((v) => v.details?.status);
    expect(statuses).toEqual(["scheduled", "scheduled", "cancelled", "cancelled", "postponed", "rescheduled", undefined]);
  });

  it("n'invente ni image, ni prix, ni billetterie absents ou invalides", () => {
    const [v] = mapTicketmasterEvents([
      {
        id: "3",
        name: "Match",
        url: "http://www.ticketmaster.fr/insecure",
        images: [{ ratio: "16_9", url: "http://s1.ticketm.net/insecure.jpg", width: 1024, height: 576 }],
        priceRanges: [{ type: "standard", currency: "EUR" }],
        dates: { start: { localDate: "2026-12-02" } },
        _embedded: { venues: [venue], attractions: [] },
      },
    ]);
    expect(v.details).toEqual({ venueName: "Le Dôme Marseille" });
  });

  it("ne perd pas toute la réponse quand un détail est null ou mal typé", () => {
    const broken = {
      id: "4",
      name: "Match",
      url: null,
      info: 42,
      images: null,
      priceRanges: [null, { currency: "EUR", min: "45" }],
      promoter: null,
      dates: { start: { localDate: "2026-12-02" }, status: { code: "constructor" } },
      _embedded: { venues: [venue], attractions: [null, { name: 7 }, { name: "Orelsan" }] },
    };
    const venues = mapTicketmasterEvents([broken as unknown as Parameters<typeof mapTicketmasterEvents>[0][number]]);
    expect(venues).toHaveLength(1);
    expect(venues[0].details).toEqual({ venueName: "Le Dôme Marseille", performers: ["Orelsan"] });
  });

  it("garde au plus 10 artistes", () => {
    const attractions = Array.from({ length: 15 }, (_, i) => ({ name: `Artiste ${i + 1}` }));
    const [v] = mapTicketmasterEvents([
      { id: "5", name: "Festival", dates: { start: { localDate: "2026-12-02" } }, _embedded: { venues: [venue], attractions } },
    ]);
    expect(v.details?.performers).toHaveLength(10);
  });
});

describe("API Adresse (Géoplateforme)", () => {
  it("met la rue en titre et la ville en sous-titre", () => {
    const r = mapAddressFeature({
      geometry: { coordinates: [-1.68545, 48.100032] },
      properties: { label: "Rue de la Paix 35000 Rennes", name: "Rue de la Paix", city: "Rennes", postcode: "35000", context: "35, Ille-et-Vilaine, Bretagne", type: "street" },
    });
    expect(r).toEqual({
      displayName: "Rue de la Paix, 35000 Rennes",
      address: "35000 Rennes, 35, Ille-et-Vilaine, Bretagne",
      coords: { lat: 48.100032, lng: -1.68545 },
      type: "street",
    });
  });

  it("affiche une commune avec son code postal", () => {
    const r = mapAddressFeature({
      geometry: { coordinates: [-1.68, 48.11] },
      properties: { label: "Rennes", name: "Rennes", city: "Rennes", postcode: "35000", context: "35, Ille-et-Vilaine, Bretagne", type: "municipality" },
    });
    expect(r.displayName).toBe("Rennes, 35000");
    expect(r.address).toBe("35, Ille-et-Vilaine, Bretagne");
  });
});

describe("isShortEvent", () => {
  it("écarte les activités permanentes étalées sur des années", async () => {
    const { isShortEvent } = await import("@/src/adapters/events/opendata.adapter");
    expect(isShortEvent("2021-06-20T08:00:00+00:00", "2027-12-30T18:00:00+00:00")).toBe(false);
    expect(isShortEvent("2026-12-09T18:00:00+00:00", "2026-12-13T23:00:00+00:00")).toBe(true);
    expect(isShortEvent(null, null)).toBe(false);
  });
});
