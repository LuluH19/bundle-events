import type { BookingKey, BundleSnapshot, BundleSummary } from "@/src/types";

export function mergeBundleSummaries(lists: BundleSummary[][], limit: number): BundleSummary[] {
  const byUuid = new Map<string, BundleSummary>();
  for (const list of lists) for (const b of list) if (!byUuid.has(b.uuid)) byUuid.set(b.uuid, b);
  return [...byUuid.values()]
    .sort((a, b) => Date.parse(b.updated_at ?? b.created_at) - Date.parse(a.updated_at ?? a.created_at))
    .slice(0, limit);
}

export type BundleBookingStatus = "booked" | "partial" | "none";

export function bundleBookingKeys(data: BundleSnapshot): BookingKey[] {
  const keys: BookingKey[] = [];
  if (data.outboundOption) keys.push("outbound");
  if (data.selectedHotel) keys.push("hotel");
  if (data.roundTrip && data.returnOption) keys.push("return");
  return keys;
}

export function bundleBookingStatus(data: BundleSnapshot): BundleBookingStatus {
  const keys = bundleBookingKeys(data);
  const done = keys.filter((k) => data.booked?.[k]).length;
  if (keys.length > 0 && done === keys.length) return "booked";
  return done > 0 ? "partial" : "none";
}
