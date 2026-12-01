import { NextRequest } from "next/server";
import type { PriceLeg, PriceQuote } from "@/src/types";
import { sncfTariffQuote, trainlineQuote } from "@/src/adapters/prices";
import { apiCacheConfig, pricesConfig } from "@/src/config";
import { cached, type CachedResult } from "@/src/lib/api-cache";
import { limitProviderRoute } from "@/src/lib/rate-limit";
import { PRICE_LEG_ERROR, priceEndsKey, priceLegKey, readPriceLeg } from "@/src/utils/price-leg";

type QuoteStep = { source: string; run: () => Promise<CachedResult<{ quote: PriceQuote | null }>> };

/**
 * Each step is cached on its own (shared cache, stale copy, circuit breaker, quota).
 * "No fare" is a cached answer (`quote: null`); only an unreachable provider moves on
 * with nothing stored.
 */
function priceSteps(leg: PriceLeg): QuoteStep[] {
  const sncf: QuoteStep = {
    source: "sncf-tariffs",
    run: () =>
      cached({
        provider: "sncf-opendata",
        key: `tariff:${priceEndsKey(leg)}`,
        ...apiCacheConfig.policies.tariffQuote,
        fetcher: async () => ({ quote: await sncfTariffQuote(leg) }),
      }),
  };
  // Trainline blocks server IPs (DataDome 403): only tried when explicitly enabled.
  if (!pricesConfig.trainlineLivePrices) return [sncf];
  const trainline: QuoteStep = {
    source: "trainline",
    run: () =>
      cached({
        provider: "trainline",
        key: `quote:${priceLegKey(leg)}`,
        ...apiCacheConfig.policies.priceQuote,
        fetcher: async () => ({ quote: await trainlineQuote(leg) }),
      }),
  };
  return [trainline, sncf];
}

export async function GET(request: NextRequest) {
  const limited = limitProviderRoute(request, "prices/train");
  if (limited) return limited;

  const leg = readPriceLeg(request.nextUrl.searchParams);
  if (!leg) return Response.json({ error: PRICE_LEG_ERROR }, { status: 400 });

  const headers: Record<string, string> = { "X-Data-Source": "none" };
  for (const step of priceSteps(leg)) {
    try {
      const { data, status } = await step.run();
      headers["X-Cache"] = status;
      if (data.quote) return Response.json({ quote: data.quote }, { headers: { ...headers, "X-Data-Source": step.source } });
    } catch (e) {
      delete headers["X-Cache"];
      console.warn(`[prices/train] ${step.source} unavailable:`, (e as Error).message);
    }
  }
  // The client then keeps its distance-based estimate (« ≈ X € · Prix estimé »).
  return Response.json({ quote: null }, { headers });
}
