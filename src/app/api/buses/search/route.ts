import { NextRequest } from "next/server";
import type { BusNetwork } from "@/src/types";
import data from "@/src/utils/constants/bus-network.json";
import { findBusConnection } from "@/src/utils/algorithms/bus-connection";

const network = data as unknown as BusNetwork;

function parseCoord(raw: string | null, max: number): number | null {
  if (!raw || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && Math.abs(n) <= max ? n : null;
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const fromLat = parseCoord(sp.get("fromLat"), 90);
  const fromLng = parseCoord(sp.get("fromLng"), 180);
  const toLat = parseCoord(sp.get("toLat"), 90);
  const toLng = parseCoord(sp.get("toLng"), 180);
  if (fromLat === null || fromLng === null || toLat === null || toLng === null) {
    return Response.json({ error: "Valid fromLat, fromLng, toLat and toLng required" }, { status: 400 });
  }
  const connection = findBusConnection(network, { lat: fromLat, lng: fromLng }, { lat: toLat, lng: toLng }, sp.get("date") ?? undefined);
  return Response.json(
    { connection, validTo: network.validTo },
    { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" } }
  );
}
