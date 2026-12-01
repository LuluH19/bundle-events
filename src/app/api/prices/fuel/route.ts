import { NextRequest } from "next/server";
import { fetchFuelPrices } from "@/src/adapters/prices";
import { apiCacheConfig, pricesConfig } from "@/src/config";
import { cached } from "@/src/lib/api-cache";
import { limitProviderRoute } from "@/src/lib/rate-limit";

export async function GET(request: NextRequest) {
  const limited = limitProviderRoute(request, "prices/fuel");
  if (limited) return limited;

  try {
    const { data: prices, status } = await cached({
      provider: "prix-carburants",
      key: "national-average",
      ...apiCacheConfig.policies.fuel,
      fetcher: fetchFuelPrices,
    });
    return Response.json(
      { pricePerLitre: (prices.gazole + prices.sp95) / 2, ...prices, source: "prix-carburants" },
      { headers: { "X-Cache": status } }
    );
  } catch (e) {
    console.warn("[prices/fuel] fallback price:", (e as Error).message);
    return Response.json({ pricePerLitre: pricesConfig.fallbackFuelPrice, source: "fallback" });
  }
}
