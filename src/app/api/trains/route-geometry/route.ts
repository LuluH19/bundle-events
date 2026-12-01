import { NextRequest } from "next/server";
import { StopCoord, RouteSection } from "@/src/types";
import { apiCacheConfig, sncfConfig, openRailwayRoutingConfig } from "@/src/config";
import { cached } from "@/src/lib/api-cache";
import { isUrbanLine, railProfiles, sncfTrainName, sncfTrainNumber, sncfTrainType } from "@/src/utils/sncf-display";
import { fetchRoadRoute } from "@/src/services/road-routing";
import { normalizeStationName } from "@/src/utils/algorithms/segments";
import { geometrySearchDatetime, representativeJourneyIndex } from "@/src/utils/algorithms/representative-journey";
import { limitProviderRoute } from "@/src/lib/rate-limit";

export const dynamic = "force-dynamic";

type Geometry = { coordinates: [number, number][]; sections: RouteSection[]; stops: string[]; precise?: boolean };

export async function GET(request: NextRequest) {
  const limited = limitProviderRoute(request, "trains/route-geometry");
  if (limited) return limited;

  const fromId = request.nextUrl.searchParams.get("from");
  const toId = request.nextUrl.searchParams.get("to");

  if (!fromId || !toId) {
    return Response.json({ error: "from and to SNCF stop_area IDs required" }, { status: 400 });
  }

  const apiKey = sncfConfig.apiKey;
  if (!apiKey) {
    return Response.json({ error: "SNCF_API_KEY not configured" }, { status: 500 });
  }

  // Rails do not move: one computation per station pair, shared by every user for a week.
  try {
    const { data, status } = await cached({
      provider: "sncf",
      key: `geometry:v6:${fromId}:${toId}`,
      ...apiCacheConfig.policies.routeGeometry,
      fetcher: () => buildGeometry(fromId, toId, apiKey),
      shouldStore: (g) => g.sections.length > 0 && g.precise !== false,
    });
    return Response.json(data, { headers: { "X-Cache": status } });
  } catch {
    // The client falls back to OpenRailRouting on an empty geometry.
    return Response.json({ coordinates: [], sections: [] });
  }
}

async function buildGeometry(fromId: string, toId: string, apiKey: string): Promise<Geometry> {
  // 1. Find a journey to get the vehicle_journey/line
  const journeyRes = await fetch(
    `${sncfConfig.baseUrl}/coverage/sncf/journeys?${new URLSearchParams({ from: fromId, to: toId, datetime: geometrySearchDatetime(new Date()), count: "5", disable_geojson: "false" })}`,
    { headers: { Authorization: `Basic ${btoa(apiKey + ":")}` } }
  );

  if (!journeyRes.ok) {
    throw new Error(`SNCF journeys error: ${journeyRes.status}`);
  }
  const journeyData = await journeyRes.json();
  const journey = journeyData.journeys?.[representativeJourneyIndex(journeyData.journeys)];
  if (!journey) {
    return { coordinates: [], sections: [], stops: [] };
  }

  // 2. Process sections to build coordinates per section (for styling)
  const resultSections: RouteSection[] = [];
  let precise = true;
  const allStops: string[] = [];

  for (const section of journey.sections) {
    if (section.type === "waiting") continue;

    let mode = "train";
    let color: string | undefined = undefined;
    let label: string | undefined = undefined;
    const fromName = section.from?.name || section.from?.stop_area?.name || "";
    const toName = section.to?.name || section.to?.stop_area?.name || "";

    // Drop zero-length transfers inside the same station (e.g. "Paris Gare de Lyon" -> "Paris Gare de Lyon").
    if (
      section.type !== "public_transport" && section.type !== "on_demand_transport" &&
      normalizeStationName(fromName) !== "" &&
      normalizeStationName(fromName) === normalizeStationName(toName)
    ) {
      continue;
    }
    let sectionCoords: [number, number][] = [];

    // Extract transport display info (color, label)
    const di = section.display_informations;
    if (di) {
      if (di.color) {
        color = di.color.startsWith("#") ? di.color : `#${di.color}`;
      }
      label = [sncfTrainName(di, section.links), sncfTrainNumber(di)].filter(Boolean).join(" ") || di.name || "";
    }

    if (section.type !== "public_transport" && section.type !== "on_demand_transport") {
      mode = "walking";
      color = "#94a3b8";
      label = "Transfert à pied";
    }

    // 1. Gather all intermediate stops from SNCF
    const sectionStops: StopCoord[] = [];
    const vjLink = section.links?.find((l: { type: string }) => l.type === "vehicle_journey");
    if (vjLink?.id) {
      const vjRes = await fetch(
        `${sncfConfig.baseUrl}/coverage/sncf/vehicle_journeys/${encodeURIComponent(vjLink.id)}?depth=2`,
        { headers: { Authorization: `Basic ${btoa(apiKey + ":")}` } }
      );

      if (vjRes.ok) {
        const vjData = await vjRes.json();
        const vj = vjData.vehicle_journeys?.[0];
        if (vj?.stop_times) {
          let recording = false;
          for (const st of vj.stop_times) {
            const sp = st.stop_point;
            
            if (!recording) {
              const matchFromId = sp?.id === section.from?.id || sp?.id === section.from?.stop_point?.id || sp?.stop_area?.id === section.from?.id;
              const matchFromName = sp?.name === section.from?.name;
              if (matchFromId || matchFromName) {
                recording = true;
              }
            }

            if (recording && sp?.coord?.lat && sp?.coord?.lon) {
              sectionStops.push({
                name: sp.name,
                lat: parseFloat(sp.coord.lat),
                lng: parseFloat(sp.coord.lon),
              });
            }

            if (recording) {
              const matchToId = sp?.id === section.to?.id || sp?.id === section.to?.stop_point?.id || sp?.stop_area?.id === section.to?.id;
              const matchToName = sp?.name === section.to?.name;
              if (matchToId || matchToName) {
                break;
              }
            }
          }
        }
      }
    }

    if (sectionStops.length === 0) {
      if (section.from?.stop_point?.coord) {
        const c = section.from.stop_point.coord;
        sectionStops.push({ name: section.from.name, lat: parseFloat(c.lat), lng: parseFloat(c.lon) });
      }
      if (section.to?.stop_point?.coord) {
        const c = section.to.stop_point.coord;
        sectionStops.push({ name: section.to.name, lat: parseFloat(c.lat), lng: parseFloat(c.lon) });
      }
    }

    // Add stop names to allStops
    sectionStops.forEach(s => {
      if (!allStops.includes(s.name)) allStops.push(s.name);
    });

    // 2. Fetch routing
    if (sectionStops.length >= 2) {
      if (mode === "train") {
        const startNode = sectionStops[0];
        const endNode = sectionStops[sectionStops.length - 1];
        const type = sncfTrainType(di, section.links);
        for (const profile of railProfiles(type)) {
          try {
            const url = `${openRailwayRoutingConfig.routingBaseUrl}/route?point=${startNode.lat},${startNode.lng}&point=${endNode.lat},${endNode.lng}&profile=${profile}&points_encoded=false`;
            const ormRes = await fetch(url, { headers: { "User-Agent": openRailwayRoutingConfig.userAgent } });
            if (!ormRes.ok) continue;
            const ormData = await ormRes.json();
            if (ormData.paths?.length > 0 && ormData.paths[0].points?.coordinates) {
              sectionCoords = ormData.paths[0].points.coordinates.map(
                ([lng, lat]: [number, number]) => [lat, lng]
              );
              break;
            }
          } catch (err) {
            console.error("OpenRailRouting fetch error", err);
          }
        }
        if (sectionCoords.length === 0 && !isUrbanLine(type)) precise = false;
      }
      
      if (sectionCoords.length === 0 && mode !== "train") {
        try {
          const road = await fetchRoadRoute(sectionStops, mode === "walking" ? "walking" : "car");
          sectionCoords = road.coordinates;
        } catch (err) {
          console.error("Road routing error", err);
        }
      }
    }

    // 3. Fallback to section.geojson if APIs failed or didn't run (e.g. OpenRailRouting failed)
    if (sectionCoords.length === 0 && section.geojson?.coordinates && section.geojson.coordinates.length > 0) {
      if (section.geojson.type === "MultiLineString") {
        // Flatten MultiLineString
        sectionCoords = section.geojson.coordinates.flat().map(
          ([lng, lat]: [number, number]) => [lat, lng]
        );
      } else {
        sectionCoords = section.geojson.coordinates.map(
          ([lng, lat]: [number, number]) => [lat, lng]
        );
      }
    }

    // 4. Fallback to connecting intermediate stops
    if (sectionCoords.length === 0 && sectionStops.length >= 2) {
      sectionCoords = sectionStops.map(s => [s.lat, s.lng]);
    }

    // Straight line fallback if OSRM and geojson both failed
    if (sectionCoords.length === 0) {
      const fromLat = section.from?.stop_point?.coord?.lat || section.from?.coord?.lat;
      const fromLng = section.from?.stop_point?.coord?.lon || section.from?.coord?.lon;
      const toLat = section.to?.stop_point?.coord?.lat || section.to?.coord?.lat;
      const toLng = section.to?.stop_point?.coord?.lon || section.to?.coord?.lon;
      if (fromLat && fromLng && toLat && toLng) {
        sectionCoords = [
          [parseFloat(fromLat), parseFloat(fromLng)],
          [parseFloat(toLat), parseFloat(toLng)]
        ];
      }
    }

    if (sectionCoords.length > 0) {
      resultSections.push({
        mode,
        color,
        label,
        fromName,
        toName,
        coordinates: sectionCoords,
        durationMinutes: typeof section.duration === "number" ? section.duration / 60 : undefined,
      });
    }
  }

  // Flat coordinates for backward compatibility
  const flatCoordinates = resultSections.reduce((acc, curr) => {
    return acc.concat(curr.coordinates);
  }, [] as [number, number][]);

  return {
    coordinates: flatCoordinates,
    sections: resultSections,
    stops: allStops,
    precise,
  };
}
