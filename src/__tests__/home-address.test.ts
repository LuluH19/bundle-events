import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

const updateUserById = vi.fn();
let currentUser: { id: string; email: string | null; home: null } | null = null;

vi.mock("@/src/lib/supabase/server", () => ({
  getSupabaseAdmin: () => ({ auth: { admin: { updateUserById } } }),
}));
vi.mock("@/src/lib/supabase/session", () => ({
  getCurrentUser: async () => currentUser,
}));

import { parseHomeAddress } from "@/src/utils/home-address";
import { resetRateLimits } from "@/src/lib/rate-limit";
import { DELETE, PUT } from "@/src/app/api/me/home/route";

const HOME = { label: "12 Rue de Rivoli", address: "12 Rue de Rivoli 75004 Paris", coords: { lat: 48.855, lng: 2.357 } };

function request(method: string, body?: unknown, origin = "http://localhost:3000") {
  return new NextRequest("http://localhost:3000/api/me/home", {
    method,
    headers: { origin, host: "localhost:3000", "content-type": "application/json" },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
}

describe("parseHomeAddress", () => {
  it("keeps a clean address", () => {
    expect(parseHomeAddress({ ...HOME, label: "  12 Rue de Rivoli " })).toEqual(HOME);
  });

  it("rejects incomplete or out-of-range values", () => {
    expect(parseHomeAddress(null)).toBeNull();
    expect(parseHomeAddress({ ...HOME, label: " " })).toBeNull();
    expect(parseHomeAddress({ ...HOME, address: "x".repeat(301) })).toBeNull();
    expect(parseHomeAddress({ ...HOME, coords: { lat: 91, lng: 2 } })).toBeNull();
    expect(parseHomeAddress({ ...HOME, coords: { lat: "48", lng: 2 } })).toBeNull();
    expect(parseHomeAddress({ ...HOME, coords: { lat: Number.NaN, lng: 2 } })).toBeNull();
  });
});

describe("/api/me/home", () => {
  beforeEach(() => {
    resetRateLimits();
    updateUserById.mockReset().mockResolvedValue({ error: null });
    currentUser = { id: "user-1", email: "a@b.fr", home: null };
  });

  it("saves the address in the signed-in user's metadata", async () => {
    const res = await PUT(request("PUT", HOME));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ home: HOME });
    expect(updateUserById).toHaveBeenCalledWith("user-1", { user_metadata: { home: HOME } });
  });

  it("deletes the address", async () => {
    const res = await DELETE(request("DELETE"));
    expect(res.status).toBe(200);
    expect(updateUserById).toHaveBeenCalledWith("user-1", { user_metadata: { home: null } });
  });

  it("refuses anonymous users, other origins and invalid bodies", async () => {
    expect((await PUT(request("PUT", HOME, "https://evil.example"))).status).toBe(403);
    expect((await PUT(request("PUT", "{not json"))).status).toBe(400);
    expect((await PUT(request("PUT", { label: "x" }))).status).toBe(400);
    expect((await PUT(request("PUT", { ...HOME, label: "x".repeat(2000) }))).status).toBe(413);
    currentUser = null;
    expect((await PUT(request("PUT", HOME))).status).toBe(401);
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it("limits repeated updates", async () => {
    const codes = [];
    for (let i = 0; i < 11; i++) codes.push((await PUT(request("PUT", HOME))).status);
    expect(codes.at(-1)).toBe(429);
  });

  it("hides provider errors", async () => {
    updateUserById.mockResolvedValue({ error: { message: "db down" } });
    const res = await PUT(request("PUT", HOME));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "failed" });
  });
});
