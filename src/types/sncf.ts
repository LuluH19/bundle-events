type SncfCoord = { lat: string | number; lon: string | number };

interface SncfPlace {
  name: string;
  coord?: SncfCoord;
  address?: { coord?: SncfCoord };
  stop_area?: { name: string; coord?: SncfCoord };
  stop_point?: { platform_code?: string; coord?: SncfCoord };
}

export interface SNCFSection {
  type: string;
  departure_date_time?: string;
  arrival_date_time?: string;
  from?: SncfPlace;
  to?: SncfPlace;
  stop_date_times?: { stop_point?: { platform_code?: string } }[];
  geojson?: { coordinates: [number, number][] };
  links?: { type?: string; id?: string }[];
  display_informations?: {
    commercial_mode?: string;
    physical_mode?: string;
    label?: string;
    headsign?: string;
    direction?: string;
    name?: string;
    network?: string;
    trip_short_name?: string;
    code?: string;
    description?: string;
  };
}

export interface TrainDetail {
  type: string;
  name: string;
  number: string;
  network: string;
  direction: string;
  departureStation: string;
  arrivalStation: string;
  departureTime: string;
  arrivalTime: string;
  departurePlatform?: string;
  arrivalPlatform?: string;
  waitTimeAfterMinutes?: number;
}

export interface StopCoord {
  name: string;
  lat: number;
  lng: number;
}

export interface RouteSection {
  mode: string;
  color?: string;
  label?: string;
  fromName: string;
  toName: string;
  coordinates: [number, number][];
  durationMinutes?: number;
}
