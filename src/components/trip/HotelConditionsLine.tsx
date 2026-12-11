import type { HotelMapItem } from "@/src/types";
import { hotelConditions } from "@/src/utils/fare-conditions";

export function HotelConditionsLine({ hotel }: { hotel: HotelMapItem }) {
  const { cancellation, board } = hotelConditions(hotel);
  if (!cancellation && !board) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px]">
      {cancellation && <span className={`font-semibold ${cancellation.free ? "text-ok" : "text-slate-500"}`}>{cancellation.label}</span>}
      {board && <span className="text-slate-500">{board}</span>}
    </p>
  );
}
