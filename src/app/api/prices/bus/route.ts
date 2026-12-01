import { NextRequest } from "next/server";
import { flixbusQuote } from "@/src/adapters/prices";
import { apiCacheConfig } from "@/src/config";
import { cached } from "@/src/lib/api-cache";
import { limitProviderRoute } from "@/src/lib/rate-limit";
import { PRICE_LEG_ERROR, priceLegKey, readPriceLeg } from "@/src/utils/price-leg";

export async function GET(request: NextRequest) {
  const limited = limitProviderRoute(request, "prices/bus");
  if (limited) return limited;

  const leg = readPriceLeg(request.nextUrl.searchParams);
  if (!leg) return Response.json({ error: PRICE_LEG_ERROR }, { status: 400 });

  try {
    // "No ride" is cached too (`quote: null`): only an unreachable FlixBus is retried.
    const { data, status } = await cached({
      provider: "flixbus",
      key: `quote:${priceLegKey(leg)}`,
      ...apiCacheConfig.policies.priceQuote,
      fetcher: async () => ({ quote: await flixbusQuote(leg) }),
    });
    return Response.json(
      { quote: data.quote },
      { headers: { "X-Data-Source": data.quote ? "flixbus" : "none", "X-Cache": status } }
    );
  } catch (e) {
    // The client then keeps its distance-based estimate.
    console.warn("[prices/bus] FlixBus unavailable:", (e as Error).message);
    return Response.json({ quote: null }, { headers: { "X-Data-Source": "none" } });
  }
}
