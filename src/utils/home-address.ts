import type { HomeAddress } from "@/src/types";

export const HOME_LABEL_MAX = 120;
export const HOME_ADDRESS_MAX = 300;

export function parseHomeAddress(value: unknown): HomeAddress | null {
  if (!value || typeof value !== "object") return null;
  const { label, address, coords } = value as Record<string, unknown>;
  if (typeof label !== "string" || typeof address !== "string") return null;
  const cleanLabel = label.trim();
  const cleanAddress = address.trim();
  if (!cleanLabel || !cleanAddress || cleanLabel.length > HOME_LABEL_MAX || cleanAddress.length > HOME_ADDRESS_MAX) return null;
  if (!coords || typeof coords !== "object") return null;
  const { lat, lng } = coords as Record<string, unknown>;
  if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { label: cleanLabel, address: cleanAddress, coords: { lat, lng } };
}
