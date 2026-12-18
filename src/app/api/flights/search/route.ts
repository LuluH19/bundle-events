import { NextRequest } from "next/server";
import { apiCacheConfig, travelpayoutsConfig } from "@/src/config";
import { cached } from "@/src/lib/api-cache";
import { normalizeFlights } from "@/src/adapters/flights/travelpayouts.adapter";

const IATA_RE = /^[A-Z]{3}$/i;
const DEPARTURE_AT_RE = /^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/;
const FETCH_TIMEOUT_MS = 8000;

export async function GET(request: NextRequest) {
  const rawOrigin = request.nextUrl.searchParams.get("origin");
  const rawDestination = request.nextUrl.searchParams.get("destination");
  const departureAt = request.nextUrl.searchParams.get("departure_at");

  if (!rawOrigin || !rawDestination || !IATA_RE.test(rawOrigin) || !IATA_RE.test(rawDestination)) {
    return Response.json({ error: "Valid 3-letter origin and destination IATA codes required" }, { status: 400 });
  }
  if (departureAt && !DEPARTURE_AT_RE.test(departureAt)) {
    return Response.json({ error: "departure_at must be YYYY-MM or YYYY-MM-DD" }, { status: 400 });
  }

  const origin = rawOrigin.toUpperCase();
  const destination = rawDestination.toUpperCase();

  const token = travelpayoutsConfig.apiKey;
  if (!token) {
    return Response.json({ error: "API key not configured" }, { status: 500 });
  }

  const params = new URLSearchParams({
    origin,
    destination,
    token,
    currency: "EUR",
    sorting: "price",
    limit: "5",
  });

  if (departureAt) {
    params.set("departure_at", departureAt);
  }

  // The token stays out of the cache key.
  try {
    const { data: flights, status } = await cached({
      provider: "travelpayouts",
      key: `prices:${origin}:${destination}:${departureAt || "any"}`,
      ...apiCacheConfig.policies.flights,
      fetcher: () => fetchFlights(params),
    });
    return Response.json(
      { flights: normalizeFlights(flights) },
      { headers: { "X-Cache": status, "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } }
    );
  } catch {
    return Response.json({ flights: [], degraded: true }, { status: 503 });
  }
}

async function fetchFlights(params: URLSearchParams) {
  const res = await fetch(
    `${travelpayoutsConfig.baseUrl}/prices_for_dates?${params}`,
    { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }
  );

  if (!res.ok) {
    throw new Error(`Travelpayouts error: ${res.status}`);
  }

  const data = await res.json();

  if (!data.success || !data.data?.length) {
    return [];
  }

  return data.data.map(
    (f: {
      origin: string;
      destination: string;
      price: number;
      departure_at: string;
      return_at?: string;
      airline: string;
      flight_number: string;
      transfers: number;
      duration: number;
      duration_to: number;
    }) => ({
      origin: f.origin,
      destination: f.destination,
      price: f.price,
      airline: f.airline,
      flightNumber: f.flight_number,
      departureAt: f.departure_at,
      transfers: f.transfers,
      durationMinutes: f.duration_to || f.duration,
    })
  );
}
