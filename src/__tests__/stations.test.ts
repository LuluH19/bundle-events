import { describe, expect, it } from "vitest";
import { isMainStation, pickStationPair, rankStations } from "@/src/utils/algorithms/stations";

const st = (id: string, uic: string, lat: number, lng: number) => ({ id, sncfId: `stop_area:SNCF:${uic}`, coords: { lat, lng } });

const venueLyon = { lat: 45.7605, lng: 4.827 };
const saintPaul = st("saint-paul", "87721159", 45.7661, 4.8273);
const perrache = st("perrache", "87722025", 45.7487, 4.8259);
const partDieu = st("part-dieu", "87723197", 45.7606, 4.8594);
const villefranche = st("far-main", "87721001", 45.98, 4.72);

describe("isMainStation", () => {
  it("reconnaît une grande gare par son code UIC", () => {
    expect(isMainStation(perrache)).toBe(true);
    expect(isMainStation(saintPaul)).toBe(false);
  });
});

describe("isMainStation with the new SNCF ids", () => {
  const navitia = (name: string, uuid: string, lat: number, lng: number) => ({
    id: `stop_area:SNC:FR::LMU:${uuid}:`,
    sncfId: `stop_area:SNC:FR::LMU:${uuid}:`,
    name,
    coords: { lat, lng },
  });
  const partDieuNew = navitia("Lyon Part Dieu", "6af3bc70-cb0a-11e8-8bfa-f784c1c7c611", 45.760596, 4.859409);
  const saintPaulNew = navitia("Lyon Saint-Paul", "60af1ac0-cb0a-11e8-8bfa-f784c1c7c611", 45.766077, 4.826954);
  const feuillee = { ...navitia("Lyon-Saint-Paul La Feuillée", "b8030fc0-cb0a-11e8-8bfa-f784c1c7c611", 45.765943, 4.827477), sncfId: "stop_area:SNC:FR::LMO:b8030fc0-cb0a-11e8-8bfa-f784c1c7c611:" };
  const gareDeLyon = { id: "stop_area:IDFM:73626", sncfId: "stop_area:IDFM:73626", name: "Gare de Lyon", coords: { lat: 48.8443, lng: 2.3744 } };
  const bercy = navitia("Paris Bercy Bourg. Pays d'Auv.", "a2109f70-cb0a-11e8-8bfa-f784c1c7c611", 48.8392, 2.3826);

  it("reconnaît une grande gare par son nom quand l'identifiant n'a plus de code UIC", () => {
    expect(isMainStation(partDieuNew)).toBe(true);
    expect(isMainStation(gareDeLyon)).toBe(true);
    expect(isMainStation(saintPaulNew)).toBe(false);
    expect(isMainStation(feuillee)).toBe(false);
  });

  it("part de Lyon Part Dieu et arrive à Gare de Lyon pour un Lyon → Paris Bercy", () => {
    const pair = pickStationPair({ lat: 45.76511, lng: 4.835769 }, { lat: 48.8388, lng: 2.3786 }, [feuillee, saintPaulNew, partDieuNew], [bercy, gareDeLyon]);
    expect(pair?.map((s) => s.name)).toEqual(["Lyon Part Dieu", "Gare de Lyon"]);
  });
});

describe("rankStations", () => {
  it("préfère une grande gare proche à la petite gare la plus proche", () => {
    expect(rankStations(venueLyon, [saintPaul, partDieu, perrache])[0].id).toBe("perrache");
  });

  it("garde la gare la plus proche si aucune grande gare n'est à moins de 4 km de plus", () => {
    const local = st("local", "87000001", 45.9, 4.7);
    expect(rankStations({ lat: 45.9, lng: 4.7 }, [local, perrache])[0].id).toBe("local");
  });
});

describe("pickStationPair", () => {
  it("évite de partir et d'arriver à la même gare", () => {
    const pair = pickStationPair(venueLyon, venueLyon, [perrache, saintPaul], [perrache, saintPaul]);
    expect(pair?.[0].id).not.toBe(pair?.[1].id);
  });

  it("renvoie null sans gare", () => {
    expect(pickStationPair(venueLyon, venueLyon, [], [villefranche])).toBeNull();
  });
});
