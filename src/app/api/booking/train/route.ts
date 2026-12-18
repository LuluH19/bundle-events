import { NextRequest, NextResponse } from "next/server";
import { resolveTrainlineUrn } from "@/src/lib/trainline";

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

  let origin: string | null = null;
  let destination: string | null = null;
  try {
    [origin, destination] = await Promise.all([
      resolveTrainlineUrn(fromName, fromLat, fromLng),
      resolveTrainlineUrn(toName, toLat, toLng),
    ]);
  } catch {
    // Fall back to Google Maps below.
  }

  // Fallback: no URN resolved -> Google Maps transit itinerary for the same leg.
  if (!origin || !destination) {
    const gmaps = `https://www.google.com/maps/dir/?api=1&origin=${fromLat},${fromLng}&destination=${toLat},${toLng}&travelmode=transit`;
    return NextResponse.redirect(gmaps);
  }

  const params = new URLSearchParams({
    journeySearchType: returnDate ? "return" : "single",
    origin,
    destination,
    outwardDate: `${date}T08:00:00`,
    outwardDateType: "departAfter",
    selectedTab: "train",
    lang: "fr",
  });
  // Trainline drops the search when passengers[] is missing or empty -> one adult.
  params.append("passengers[]", "1995-01-01");
  if (returnDate) {
    params.set("inwardDate", `${returnDate}T08:00:00`);
    params.set("inwardDateType", "departAfter");
  }

  return NextResponse.redirect(`https://www.thetrainline.com/book/results?${params}`);
}
