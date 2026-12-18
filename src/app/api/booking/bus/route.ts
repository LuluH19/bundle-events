import { NextRequest, NextResponse } from "next/server";
import { flixbusSearchUrl, resolveFlixbusCityId } from "@/src/lib/flixbus";

function parseCoord(raw: string | null, max: number): number | null {
  if (!raw || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && Math.abs(n) <= max ? n : null;
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const fromName = sp.get("fromName");
  const toName = sp.get("toName");
  const fromLat = parseCoord(sp.get("fromLat"), 90);
  const fromLng = parseCoord(sp.get("fromLng"), 180);
  const toLat = parseCoord(sp.get("toLat"), 90);
  const toLng = parseCoord(sp.get("toLng"), 180);
  const date = sp.get("date"); // YYYY-MM-DD
  const returnDate = sp.get("returnDate");

  if (!fromName || !toName || !date || fromLat === null || fromLng === null || toLat === null || toLng === null) {
    return NextResponse.json({ error: "fromName, toName, date and valid coordinates required" }, { status: 400 });
  }

  let departureCity: string | null = null;
  let arrivalCity: string | null = null;
  try {
    [departureCity, arrivalCity] = await Promise.all([
      resolveFlixbusCityId(fromName, fromLat, fromLng),
      resolveFlixbusCityId(toName, toLat, toLng),
    ]);
  } catch {
    // Fall back to Google Maps below.
  }

  // Fallback: no city UUID (or both ends in the same FlixBus city, which leaves the
  // shop loading forever) -> Google Maps transit itinerary for the same leg.
  if (!departureCity || !arrivalCity || departureCity === arrivalCity) {
    const gmaps = `https://www.google.com/maps/dir/?api=1&origin=${fromLat},${fromLng}&destination=${toLat},${toLng}&travelmode=transit`;
    return NextResponse.redirect(gmaps);
  }

  return NextResponse.redirect(flixbusSearchUrl(departureCity, arrivalCity, date, returnDate));
}
