import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

const T0 = Date.UTC(2026, 0, 1);
const UUID = "3f2b8c1e-4d5a-4b6c-9e8f-0a1b2c3d4e5f";
const store = { exists: true, savedAt: null as number | null, writes: 0, filters: [] as string[] };

vi.mock("@/src/lib/supabase/server", () => ({
  getSupabaseAdmin: () => ({
    from: () => ({
      update: (row: { data: { savedAt?: number } }) => {
        const chain = {
          filter: "",
          eq() {
            return chain;
          },
          or(f: string) {
            chain.filter = f;
            store.filters.push(f);
            return chain;
          },
          async select() {
            if (!store.exists) return { data: [], error: null };
            const incoming = row.data.savedAt ?? null;
            const allowed = !chain.filter || store.savedAt === null || (incoming !== null && store.savedAt < incoming);
            if (!allowed) return { data: [], error: null };
            store.writes += 1;
            store.savedAt = incoming;
            return { data: [{ uuid: UUID }], error: null };
          },
        };
        return chain;
      },
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: store.exists ? { uuid: UUID } : null, error: null }) }),
      }),
    }),
  }),
}));

import { PATCH } from "@/src/app/api/bundles/[uuid]/route";

const ctx = { params: Promise.resolve({ uuid: UUID }) };
const patch = (data: Record<string, unknown>) =>
  PATCH(
    new NextRequest(`http://localhost/api/bundles/${UUID}`, {
      method: "PATCH",
      body: JSON.stringify({ data }),
      headers: { origin: "http://localhost", host: "localhost" },
    }),
    ctx,
  );

beforeEach(() => {
  store.exists = true;
  store.savedAt = null;
  store.writes = 0;
  store.filters = [];
});

describe("PATCH /api/bundles/[uuid] save order", () => {
  it("applies a newer save and ignores an older one that arrives late", async () => {
    expect(await (await patch({ checkin: "2026-12-19", savedAt: T0 + 2000 })).json()).toEqual({ ok: true });
    const late = await patch({ checkin: "2026-12-18", savedAt: T0 + 1000 });
    expect(late.status).toBe(200);
    expect(await late.json()).toEqual({ ok: true, stale: true });
    expect(store.writes).toBe(1);
    expect(store.savedAt).toBe(T0 + 2000);
    expect(store.filters[0]).toContain(`data->>savedAt.is.null,data->>savedAt.lt.${T0 + 2000},data->>savedAt.gt.`);
  });

  it("still answers 404 for an unknown trip", async () => {
    store.exists = false;
    expect((await patch({ checkin: "2026-12-19", savedAt: T0 + 3000 })).status).toBe(404);
  });

  it("stamps a save that has none with the server time", async () => {
    expect((await patch({ checkin: "2026-12-19" })).status).toBe(200);
    expect(Math.abs(store.savedAt! - Date.now())).toBeLessThan(5000);
  });
});
