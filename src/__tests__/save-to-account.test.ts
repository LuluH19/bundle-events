import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

const UUID = "3f2b8c1e-4d5a-4b6c-9e8f-0a1b2c3d4e5f";
let row: { user_id: string | null; email: string | null } | null = null;
let currentUser: { id: string; email: string | null } | null = null;
const updates: { user_id: string }[] = [];

vi.mock("@/src/lib/supabase/session", () => ({
  getCurrentUser: async () => currentUser,
}));

vi.mock("@/src/lib/supabase/server", () => ({
  getSupabaseAdmin: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: row ? { ...row } : null, error: null }) }),
      }),
      update: (values: { user_id: string }) => ({
        eq: () => ({
          is: () => ({
            is: () => ({
              select: async () => {
                if (row && row.user_id === null && row.email === null) {
                  updates.push(values);
                  row = { ...row, user_id: values.user_id };
                  return { data: [{ uuid: UUID }], error: null };
                }
                return { data: [], error: null };
              },
            }),
          }),
        }),
      }),
    }),
  }),
}));

import { accountBundleStatus } from "@/src/utils/account-bundle";
import { resetRateLimits } from "@/src/lib/rate-limit";
import { GET, POST } from "@/src/app/api/me/bundles/[uuid]/route";

const ctx = (uuid = UUID) => ({ params: Promise.resolve({ uuid }) });
const req = (method: string, origin = "http://localhost:3000") =>
  new NextRequest(`http://localhost:3000/api/me/bundles/${UUID}`, { method, headers: { origin, host: "localhost:3000" } });

describe("accountBundleStatus", () => {
  const me = { id: "me", email: "me@exemple.fr" };

  it("knows a trip linked by account or by e-mail", () => {
    expect(accountBundleStatus({ user_id: "me", email: null }, me)).toEqual({ saved: true, claimable: false });
    expect(accountBundleStatus({ user_id: null, email: "ME@exemple.fr" }, me)).toEqual({ saved: true, claimable: false });
  });

  it("only lets an unowned trip be claimed", () => {
    expect(accountBundleStatus({ user_id: null, email: null }, me)).toEqual({ saved: false, claimable: true });
    expect(accountBundleStatus({ user_id: "someone", email: null }, me)).toEqual({ saved: false, claimable: false });
    expect(accountBundleStatus({ user_id: null, email: "other@exemple.fr" }, me)).toEqual({ saved: false, claimable: false });
  });
});

describe("/api/me/bundles/[uuid]", () => {
  beforeEach(() => {
    resetRateLimits();
    updates.length = 0;
    row = { user_id: null, email: null };
    currentUser = { id: "me", email: "me@exemple.fr" };
  });

  it("reports the status of a trip", async () => {
    const res = await GET(req("GET"), ctx());
    expect(await res.json()).toEqual({ saved: false, claimable: true });
  });

  it("links an unowned trip to the signed-in account", async () => {
    const res = await POST(req("POST"), ctx());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ saved: true, claimable: false });
    expect(updates).toEqual([{ user_id: "me" }]);
  });

  it("is idempotent for the owner", async () => {
    row = { user_id: "me", email: null };
    const res = await POST(req("POST"), ctx());
    expect(res.status).toBe(200);
    expect(updates).toEqual([]);
  });

  it("never takes a trip from another account", async () => {
    row = { user_id: "someone", email: null };
    const res = await POST(req("POST"), ctx());
    expect(res.status).toBe(409);
    expect(row.user_id).toBe("someone");

    row = { user_id: null, email: "other@exemple.fr" };
    const res2 = await POST(req("POST"), ctx());
    expect(res2.status).toBe(409);
    expect(row.user_id).toBeNull();
  });

  it("refuses anonymous users, other origins and unknown trips", async () => {
    expect((await POST(req("POST", "https://evil.example"), ctx())).status).toBe(403);
    expect((await POST(req("POST"), ctx("not-a-uuid"))).status).toBe(404);
    row = null;
    expect((await GET(req("GET"), ctx())).status).toBe(404);
    currentUser = null;
    expect((await GET(req("GET"), ctx())).status).toBe(401);
    expect((await POST(req("POST"), ctx())).status).toBe(401);
  });
});
