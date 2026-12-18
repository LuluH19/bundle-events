import { HotelMapItem, HotelProvider, HotelSearchCriteria } from "@/src/types";
import { getDaysDiff } from "@/src/utils/date";
import { liteApiConfig } from "@/src/config";
import { travellersConfig } from "@/src/config/travellers";

type LiteApiHotelMeta = {
  id: string;
  name?: string;
  main_photo?: string;
  address?: string;
  city_name?: string;
  latitude?: number;
  longitude?: number;
  stars?: number;
  rating?: number;
};

type LiteApiAmount = { amount?: number; currency?: string };

export type LiteApiRoomRate = {
  retailRate?: {
    total?: LiteApiAmount[];
    suggestedSellingPrice?: LiteApiAmount[];
    taxesAndFees?: (LiteApiAmount & { included?: boolean })[] | null;
  };
  boardType?: string;
  cancellationPolicies?: {
    refundableTag?: string;
    cancelPolicyInfos?: { cancelTime?: string; amount?: number }[];
  };
};

type LiteApiRate = {
  hotelId: string;
  roomTypes?: {
    offerRetailRate?: LiteApiAmount;
    suggestedSellingPrice?: LiteApiAmount;
    rates?: LiteApiRoomRate[];
  }[];
};

/**
 * Price a traveller sees on Booking.com for this rate (#139). `total` is LiteAPI's
 * net price, below the public one: we take the suggested selling price (public
 * price, rate parity with the OTAs) when it is higher, then add the taxes paid at
 * the hotel (`included: false`, e.g. city tax), since Booking.com shows « taxes
 * et frais compris ».
 */
export function publicRateAmount(rate: LiteApiRoomRate | undefined): LiteApiAmount | null {
  const total = rate?.retailRate?.total?.[0];
  const net = Number(total?.amount);
  if (!total || !Number.isFinite(net) || net <= 0) return null;
  const currency = total.currency || "EUR";
  const ssp = rate?.retailRate?.suggestedSellingPrice?.[0];
  const sspRaw = ssp && (ssp.currency || "EUR") === currency ? Number(ssp.amount) : 0;
  const sspAmount = Number.isFinite(sspRaw) ? sspRaw : 0;
  const atHotel = (rate?.retailRate?.taxesAndFees ?? [])
    .filter((t) => t && t.included === false && (t.currency || "EUR") === currency)
    .reduce((sum, t) => {
      const amt = Number(t.amount);
      return sum + (Number.isFinite(amt) && amt > 0 ? amt : 0);
    }, 0);
  return { amount: Math.max(net, sspAmount) + atHotel, currency };
}

export type RateConditions = Pick<HotelMapItem, "refundable" | "freeCancellationUntil" | "board">;

function toUtcIso(cancelTime: string): string | undefined {
  const raw = cancelTime.trim().replace(" ", "T");
  const d = new Date(/(Z|[+-]\d{2}:?\d{2})$/i.test(raw) ? raw : `${raw}Z`);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

export function readRateConditions(rate: LiteApiRoomRate | undefined): RateConditions {
  if (!rate) return {};
  const tag = rate.cancellationPolicies?.refundableTag;
  const refundable = tag === "RFN" ? true : tag === "NRFN" ? false : undefined;
  const deadlines = refundable
    ? (rate.cancellationPolicies?.cancelPolicyInfos ?? [])
        .filter((p) => p.cancelTime && Number(p.amount) > 0)
        .map((p) => toUtcIso(p.cancelTime!))
        .filter((d): d is string => !!d)
        .sort()
    : [];
  const board = rate.boardType?.trim().toUpperCase().replace(/\d+$/, "") || undefined;
  return {
    ...(refundable !== undefined && { refundable }),
    ...(deadlines[0] && { freeCancellationUntil: deadlines[0] }),
    ...(board && { board }),
  };
}

export class LiteApiHotelAdapter implements HotelProvider {
  async searchHotels(criteria: HotelSearchCriteria): Promise<HotelMapItem[]> {
    const { lat, lng, radiusKm, checkin, checkout } = criteria;
    if (!checkin || !checkout) {
      return [];
    }

    const apiKey = liteApiConfig.apiKey;

    // Errors are thrown (not swallowed into []) so the caller can serve a cached copy or fall back.
    const res = await fetch(`${liteApiConfig.baseUrl}/hotels/rates`, {
      method: "POST",
      headers: { "X-API-Key": apiKey, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(liteApiConfig.timeoutMs),
      body: JSON.stringify({
        latitude: Number(lat),
        longitude: Number(lng),
        radius: Number(radiusKm) * 1000,
        occupancies: [{ adults: travellersConfig.adults }],
        currency: "EUR",
        guestNationality: "FR",
        checkin,
        checkout,
        limit: 100,
        maxRatesPerHotel: 1,
        includeHotelData: true,
      }),
    });

    if (!res.ok) {
      throw new Error(`LiteAPI rates error: ${res.status} ${await res.text()}`);
    }
    const data = await res.json();
    const rates: LiteApiRate[] = data.data || [];
    if (!rates.length) return [];

    // Hotel metadata (name/photo/coords/stars/rating) comes straight from the
    // same rates response under `data.hotels[]` (keyed by id === rate.hotelId),
    // so we don't fire a separate /data/hotel call per hotel.
    const meta = new Map<string, LiteApiHotelMeta>(
      ((data.hotels || []) as LiteApiHotelMeta[]).map((h) => [h.id, h])
    );

    return rates
      .map((h) => {
        const detail = meta.get(h.hotelId);
        let price: number | undefined;
        let currency = "EUR";
        let bestRate: LiteApiRoomRate | undefined;
        for (const rt of h.roomTypes || []) {
          // A room type without rate details still carries its offer price.
          const rates: LiteApiRoomRate[] = rt.rates?.length
            ? rt.rates
            : rt.offerRetailRate
              ? [{ retailRate: { total: [rt.offerRetailRate], suggestedSellingPrice: rt.suggestedSellingPrice && [rt.suggestedSellingPrice] } }]
              : [];
          for (const rate of rates) {
            const pub = publicRateAmount(rate);
            if (pub?.amount && (!price || pub.amount < price)) {
              price = pub.amount;
              currency = pub.currency || "EUR";
              bestRate = rate;
            }
          }
        }

        return {
          id: `lite-${h.hotelId}`,
          name: detail?.name || h.hotelId,
          locationName: [detail?.address, detail?.city_name].filter(Boolean).join(", "),
          coords: {
            lat: detail?.latitude ?? Number(lat),
            lng: detail?.longitude ?? Number(lng),
          },
          stars: detail?.stars,
          photo: detail?.main_photo,
          pricePerNight: price ? Math.round(price / getDaysDiff(checkin, checkout)) : undefined,
          currency,
          rating: detail?.rating,
          ...readRateConditions(bestRate),
          type: "hotel",
          source: "liteapi" as const,
        };
      })
      .filter((h: HotelMapItem) => h.name !== h.id.replace("lite-", "") && h.pricePerNight != null);
  }
}
