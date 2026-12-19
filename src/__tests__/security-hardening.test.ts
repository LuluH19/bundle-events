import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const calls: { op: string; args: unknown[] }[] = [];
let updateRows: { uuid: string }[] = [{ uuid: "x" }];
let bundleOwnerId: string | null = null;
let currentUser: { id: string; email: string | null } | null = null;
let dailyTotal = 1;

function chain() {
  const q: Record<string, unknown> = {};
  for (const op of ["select", "update", "insert", "eq", "is", "or"]) {
    q[op] = (...args: unknown[]) => {
      calls.push({ op, args });
      return q;
    };
  }
  q.maybeSingle = async () => ({
    data: { uuid: "x", user_id: bundleOwnerId, data: { venue: { name: "Concert" }, checkin: "2099-05-01", roundTrip: false } },
    error: null,
  });
  q.single = async () => ({ data: { uuid: "x" }, error: null });
  q.then = (resolve: (v: unknown) => void) => resolve({ data: updateRows, error: null });
  return q;
}
const { sendBundleLinkEmail } = vi.hoisted(() => ({ sendBundleLinkEmail: vi.fn(async () => ({ link: "l", sent: true, failed: false })) }));
vi.mock("server-only", () => ({}));
vi.mock("@/src/lib/supabase/server", () => ({
  getSupabaseAdmin: () => ({ from: chain, rpc: () => ({ abortSignal: async () => ({ data: dailyTotal, error: null }) }) }),
}));
vi.mock("@/src/lib/supabase/session", async (original) => ({
  ...(await original<typeof import("@/src/lib/supabase/session")>()),
  getCurrentUser: async () => currentUser,
}));
vi.mock("@/src/lib/email", () => ({ sendBundleLinkEmail }));
vi.mock("@/src/lib/posthog-logs", () => ({ flushPostHogLogs: async () => {}, logBundleLinkEmailRequested: () => {}, logBundleCreated: () => {} }));

import { PATCH } from "@/src/app/api/bundles/[uuid]/route";
import { POST as SAVE } from "@/src/app/api/bundles/[uuid]/save/route";
import { resetRateLimits } from "@/src/lib/rate-limit";
import { proxy, config } from "@/src/proxy";
import { normalizeSavedAt, validateBundleData } from "@/src/utils/bundle-validation";
import { addDaysIso } from "@/src/utils/date";
import { priceLegKey } from "@/src/utils/price-leg";
import { isStopAreaId } from "@/src/utils/sncf-id";
import { plainLabel } from "@/src/utils/trip-recap-email";

const UUID = "11111111-1111-4111-8111-111111111111";
const ctx = { params: Promise.resolve({ uuid: UUID }) };
const request = (path: string, method: string, body: unknown, headers: Record<string, string> = {}) =>
  new NextRequest(`https://site.test${path}`, { method, body: JSON.stringify(body), headers: { host: "site.test", ...headers } });

beforeEach(() => {
  calls.length = 0;
  updateRows = [{ uuid: "x" }];
  bundleOwnerId = null;
  currentUser = null;
  dailyTotal = 1;
  sendBundleLinkEmail.mockClear();
  resetRateLimits();
});

describe("trip save time", () => {
  const now = 1_797_000_000_000;

  it("keeps a plausible time and replaces any other with the server time", () => {
    expect(normalizeSavedAt(now - 1000, now)).toBe(now - 1000);
    for (const bad of [undefined, null, 9, 9.5, -1, NaN, Number.MAX_SAFE_INTEGER, now + 3_600_000]) expect(normalizeSavedAt(bad, now)).toBe(now);
  });

  it("stores the corrected time and can overwrite a stored time from the future", async () => {
    const before = Date.now();
    const res = await PATCH(
      request("/api/bundles/x", "PATCH", { data: { savedAt: Number.MAX_SAFE_INTEGER } }, { origin: "https://site.test" }),
      ctx,
    );
    expect(res.status).toBe(200);
    const stored = (calls.find((c) => c.op === "update")!.args[0] as { data: { savedAt: number } }).data.savedAt;
    expect(stored).toBeGreaterThanOrEqual(before);
    expect(stored).toBeLessThanOrEqual(Date.now());
    const limit = /data->>savedAt\.gt\.(\d+)$/.exec(calls.find((c) => c.op === "or")!.args[0] as string)![1];
    // Postgres compares these as text.
    for (const locked of ["9", "9.5", String(Number.MAX_SAFE_INTEGER)]) expect(locked > limit).toBe(true);
  });

  it("checks origin and owner on trip updates", async () => {
    expect((await PATCH(request("/api/bundles/x", "PATCH", { data: { checkin: "2099-05-01" } }, { origin: "https://other.test" }), ctx)).status).toBe(403);

    bundleOwnerId = "owner-1";
    expect((await PATCH(request("/api/bundles/x", "PATCH", { data: { checkin: "2099-05-01" } }, { origin: "https://site.test" }), ctx)).status).toBe(403);

    currentUser = { id: "other-2", email: "other@example.fr" };
    expect((await PATCH(request("/api/bundles/x", "PATCH", { data: { checkin: "2099-05-01" } }, { origin: "https://site.test" }), ctx)).status).toBe(403);

    currentUser = { id: "owner-1", email: "owner@example.fr" };
    expect((await PATCH(request("/api/bundles/x", "PATCH", { data: { checkin: "2099-05-01" } }, { origin: "https://site.test" }), ctx)).status).toBe(200);
  });
});

describe("recap email", () => {
  const save = (headers: Record<string, string> = { origin: "https://site.test" }) => SAVE(request("/api/bundles/x/save", "POST", { email: "ami@example.fr" }, headers), ctx);

  it("never replaces the address that already holds the trip", async () => {
    expect((await save()).status).toBe(200);
    const update = calls.findIndex((c) => c.op === "update");
    expect(calls.slice(update)).toContainEqual({ op: "is", args: ["email", null] });
    expect(calls.slice(update)).toContainEqual({ op: "is", args: ["user_id", null] });
    expect(sendBundleLinkEmail).toHaveBeenCalledOnce();
  });

  it("refuses another origin and stops at the daily total, without sending", async () => {
    expect((await save({ origin: "https://other.test" })).status).toBe(403);
    dailyTotal = 1_000_000;
    expect((await save()).status).toBe(429);
    expect(sendBundleLinkEmail).not.toHaveBeenCalled();
  });

  it("turns names into one short line without a clickable address", () => {
    expect(plainLabel("Gagné !\r\nVa sur https://evil.example/x ou www.evil.example ou evil.example/y")).toBe("Gagné ! Va sur ou ou evil. example/y");
    expect(plainLabel("a".repeat(500))).toHaveLength(120);
    expect(plainLabel("Stade de France, 93200 Saint-Denis")).toBe("Stade de France, 93200 Saint-Denis");
  });
});

describe("other guards", () => {
  it("accepts only real days in a trip", () => {
    for (const checkin of ["", "2099-05-01", "2099-05-01T08:00"]) expect(validateBundleData({ checkin }).ok).toBe(true);
    for (const checkin of ["zzz", "2099-13-45"]) expect(validateBundleData({ checkin }).ok).toBe(false);
    expect(addDaysIso("zzz", 1)).toBe("");
  });

  it("recognises Navitia station ids", () => {
    expect(isStopAreaId("stop_area:SNCF:87686006")).toBe(true);
    expect(isStopAreaId("stop_area:SNC:FR::LMU:b8030fc0-cb0a-11e8-8bfa-f784c1c7c611:")).toBe(true);
    for (const id of [null, "", "2.35;48.85", "stop_area:SNCF:1/../x"]) expect(isStopAreaId(id)).toBe(false);
  });

  it("keys a fare by city name as well as position", () => {
    const leg = (name: string) => ({ from: { name: "Paris", coords: { lat: 48.8, lng: 2.3 } }, to: { name, coords: { lat: 45.7, lng: 4.8 } }, datetime: "2099-05-01T08:00" });
    expect(priceLegKey(leg("Lyon"))).not.toBe(priceLegKey(leg("Melun")));
    expect(priceLegKey(leg("Lyon"))).toBe(priceLegKey(leg(" lyon ")));
  });

  it("drops the session cookie and the referrer before PostHog", async () => {
    const res = await proxy(new NextRequest("https://site.test/ingest/e/", { headers: { cookie: "be-session=secret", referer: "https://site.test/x?jeton=secret", "content-type": "text/plain" } }));
    const kept = res.headers.get("x-middleware-override-headers")!.split(",");
    expect(kept).toContain("content-type");
    expect(kept).not.toContain("cookie");
    expect(kept).not.toContain("referer");
    expect(config.matcher).toContain("/ingest/:path*");
  });
});
