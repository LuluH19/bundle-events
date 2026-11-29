import type { BundleSummary } from "@/src/types";

export function mergeBundleSummaries(lists: BundleSummary[][], limit: number): BundleSummary[] {
  const byUuid = new Map<string, BundleSummary>();
  for (const list of lists) for (const b of list) if (!byUuid.has(b.uuid)) byUuid.set(b.uuid, b);
  return [...byUuid.values()]
    .sort((a, b) => Date.parse(b.updated_at ?? b.created_at) - Date.parse(a.updated_at ?? a.created_at))
    .slice(0, limit);
}
