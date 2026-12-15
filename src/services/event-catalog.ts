import { open, readFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import type { Venue } from "@/src/types";
import { normalizeName } from "@/src/utils/algorithms/venue-dedupe";

export interface CatalogEvent extends Venue {
  categories: Record<string, boolean>;
  sourceUrl: string;
  periods: [string, string][];
}

interface CatalogIndex {
  generatedAt: string;
  file?: string;
  cities: Record<string, [number, number]>;
  museums: Venue[];
}

let fallback: Promise<CatalogIndex> | undefined;
function bundledIndex(): Promise<CatalogIndex> {
  return fallback ??= readFile(path.join(process.cwd(), "src/data/fallback.gz"))
    .then((bytes) => JSON.parse(gunzipSync(bytes).toString()));
}

async function download(name: string, range?: string) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const url = process.env.SUPABASE_URL + "/storage/v1/object/authenticated/event-catalog/" + name;
  const response = await fetch(url, {
    headers: { apikey: key, Authorization: "Bearer " + key, ...(range ? { Range: range } : {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(2000),
  });
  if (response.status !== (range ? 206 : 200)) throw new Error("Catalog unavailable");
  return JSON.parse(gunzipSync(Buffer.from(await response.arrayBuffer())).toString());
}

let current: Promise<CatalogIndex> | undefined;
let expires = 0;

export function catalogIndex(): Promise<CatalogIndex> {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NODE_ENV === "test") {
    return bundledIndex();
  }
  if (!current || Date.now() >= expires) {
    expires = Date.now() + 300_000;
    current = download("current.gz").then((index: CatalogIndex) => {
      if (!index.file || !/^[a-f0-9]{32}\.bin$/.test(index.file)) throw new Error("Invalid catalog");
      return index;
    }).catch(bundledIndex);
  }
  return current;
}

// Every city is an independently compressed JSON array, addressed by byte range.
export async function cityCatalog(city: string): Promise<CatalogEvent[]> {
  const key = normalizeName(city);
  const index = await catalogIndex();
  if (!Object.hasOwn(index.cities, key)) return [];
  if (index.file) {
    const [offset, size] = index.cities[key];
    try {
      return await download(index.file, `bytes=${offset}-${offset + size - 1}`);
    } catch {
      // Only use the bundled offsets with the matching bundled file.
    }
  }
  const local = await bundledIndex();
  if (!Object.hasOwn(local.cities, key)) return [];
  const [offset, size] = local.cities[key];
  const file = await open(path.join(process.cwd(), "src/data/fallback.bin"), "r");
  try {
    const bytes = Buffer.alloc(size);
    const { bytesRead } = await file.read(bytes, 0, size, offset);
    if (bytesRead !== size) throw new Error("Incomplete local catalog");
    return JSON.parse(gunzipSync(bytes).toString());
  } finally {
    await file.close();
  }
}
