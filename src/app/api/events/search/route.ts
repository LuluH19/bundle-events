import { NextRequest } from "next/server";
import { findEventCategory, searchEventIdeas, searchEventsAndVenues } from "@/src/services/event-search";
import { parisIsoDate } from "@/src/utils/date";
import { isWithinHorizon, parseDateWindow, type EventDateWindow } from "@/src/utils/event-dates";

const CACHE_HEADERS = { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600" };

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const cities = (sp.get("cities") ?? "")
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean)
    .slice(0, 10);
  if (cities.length > 0) {
    const category = findEventCategory(sp.get("category"));
    const from = sp.get("from");
    const to = sp.get("to");
    let window: EventDateWindow | undefined;
    if (from !== null || to !== null) {
      const parsed = parseDateWindow(from, to);
      const today = parisIsoDate(new Date().toISOString()) ?? "";
      if (!parsed || !isWithinHorizon(parsed, today)) return Response.json({ error: "Invalid date window" }, { status: 400 });
      window = parsed;
    }
    return Response.json({ venues: await searchEventIdeas(cities, category, window), eventSource: null }, { headers: CACHE_HEADERS });
  }

  const q = sp.get("q")?.trim() ?? "";
  if (!q) return Response.json({ venues: [], eventSource: null }, { headers: CACHE_HEADERS });
  return Response.json(await searchEventsAndVenues(q), { headers: CACHE_HEADERS });
}
