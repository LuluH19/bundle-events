"use client";

import dynamic from "next/dynamic";
import type { HotelMapItem, Location, RouteOption, TripPreference } from "@/src/types";
import { Sheet } from "@/src/components/Sheet";
import type { DateSelection } from "@/src/components/DateRangePicker";
import { eventDays } from "@/src/utils/date";

const DateRangePicker = dynamic(() => import("@/src/components/DateRangePicker").then((m) => m.DateRangePicker));
const OptionList = dynamic(() => import("@/src/components/trip/OptionList").then((m) => m.OptionList));
const HotelPicker = dynamic(() => import("@/src/components/trip/HotelPicker").then((m) => m.HotelPicker));

export type Panel = "outbound" | "return" | "hotel" | "dates" | null;

interface TripPanelsProps {
  panel: Panel;
  onClose: () => void;
  roundTrip: boolean;
  onRoundTrip?: (v: boolean) => void;
  dates: DateSelection;
  onDates: (d: DateSelection) => void;
  outboundOptions: RouteOption[];
  returnOptions: RouteOption[];
  selectedOutboundId: string | null;
  selectedReturnId: string | null;
  optionsLoading: boolean;
  pricesLoading?: boolean;
  onSelectOutbound: (id: string) => void;
  onSelectReturn: (id: string) => void;
  hotels: HotelMapItem[];
  stayCheckout: string;
  venue: Location | null;
  selectedHotel: HotelMapItem | null;
  preference: TripPreference;
  hotelRadius: number;
  onHotelRadius: (r: number) => void;
  hotelLoading: boolean;
  hotelError: string;
  onChooseHotel: (h: HotelMapItem) => void;
}

export function TripPanels(p: TripPanelsProps) {
  if (p.panel === "dates") {
    return (
      <DateRangePicker
        open
        onClose={p.onClose}
        roundTrip={p.roundTrip}
        onRoundTripChange={p.onRoundTrip}
        value={p.dates}
        onApply={p.onDates}
        eventDates={eventDays(p.venue?.startDate, p.venue?.endDate)}
      />
    );
  }

  if (p.panel === "outbound") {
    return (
      <Sheet open title="Changer l'aller" onClose={p.onClose}>
        <OptionList
          direction="outbound"
          options={p.outboundOptions}
          selectedId={p.selectedOutboundId}
          loading={p.optionsLoading}
          pricesLoading={p.pricesLoading}
          onSelect={(id) => {
            p.onSelectOutbound(id);
            p.onClose();
          }}
        />
      </Sheet>
    );
  }

  if (p.panel === "return") {
    return (
      <Sheet open title="Changer le retour" onClose={p.onClose}>
        <OptionList
          direction="return"
          options={p.returnOptions}
          selectedId={p.selectedReturnId}
          loading={p.optionsLoading}
          pricesLoading={p.pricesLoading}
          onSelect={(id) => {
            p.onSelectReturn(id);
            p.onClose();
          }}
        />
      </Sheet>
    );
  }

  if (p.panel === "hotel") {
    return (
      <Sheet open title="Changer d'hôtel" onClose={p.onClose}>
        <HotelPicker
          hotels={p.hotels}
          venue={p.venue}
          selected={p.selectedHotel}
          preference={p.preference}
          radius={p.hotelRadius}
          onRadius={p.onHotelRadius}
          loading={p.hotelLoading}
          error={p.hotelError}
          checkin={p.dates.checkin}
          checkout={p.stayCheckout}
          onChoose={(h) => {
            p.onChooseHotel(h);
            p.onClose();
          }}
        />
      </Sheet>
    );
  }

  return null;
}
