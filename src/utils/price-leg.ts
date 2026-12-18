import type { PriceLeg } from "@/src/types";

export function readPriceLeg(sp: URLSearchParams): PriceLeg | null {
  const fromName = sp.get("fromName");
  const toName = sp.get("toName");
  const datetime = sp.get("datetime");
  const coords = ["fromLat", "fromLng", "toLat", "toLng"].map((k) => {
    const raw = sp.get(k);
    return raw !== null && raw.trim() !== "" ? Number(raw) : NaN;
  });
  if (!fromName || !toName || !datetime || !/^\d{4}-\d{2}-\d{2}/.test(datetime) || !coords.every(Number.isFinite)) return null;
  const [fromLat, fromLng, toLat, toLng] = coords;
  if (Math.abs(fromLat) > 90 || Math.abs(toLat) > 90 || Math.abs(fromLng) > 180 || Math.abs(toLng) > 180) return null;
  return {
    from: { name: fromName, coords: { lat: fromLat, lng: fromLng } },
    to: { name: toName, coords: { lat: toLat, lng: toLng } },
    datetime,
  };
}

export function priceLegParams(leg: PriceLeg): URLSearchParams {
  return new URLSearchParams({
    fromName: leg.from.name,
    fromLat: String(leg.from.coords.lat),
    fromLng: String(leg.from.coords.lng),
    toName: leg.to.name,
    toLat: String(leg.to.coords.lat),
    toLng: String(leg.to.coords.lng),
    datetime: leg.datetime,
  });
}

/** Cache key: names (FlixBus looks the city up by name), ~100 m precision on both ends, departure rounded to the hour. */
export const priceLegKey = (leg: PriceLeg) =>
  [leg.from.coords.lat, leg.from.coords.lng, leg.to.coords.lat, leg.to.coords.lng]
    .map((n) => n.toFixed(3))
    .concat(leg.datetime.slice(0, 13), [leg.from.name, leg.to.name].map((n) => encodeURIComponent(n.trim().toLowerCase().slice(0, 120))))
    .join("|");

export const PRICE_LEG_ERROR = "fromName, fromLat, fromLng, toName, toLat, toLng and datetime required";
