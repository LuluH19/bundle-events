import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const usage = vi.hoisted(() => {
  process.env.API_DAILY_LIMIT_SNCF = "10";
  return new Map<string, number>();
});

vi.mock("server-only", () => ({}));
vi.mock("@/src/config/sncf", () => ({ sncfConfig: { baseUrl: "https://sncf.test", apiKey: "test", timeoutMs: 4000, transitTimeoutMs: 2000 } }));
vi.mock("@/src/lib/posthog-logs", () => ({ logApiDegraded: vi.fn() }));
vi.mock("@/src/lib/supabase/server", () => ({
  getSupabaseAdmin: () => ({
    rpc: (_name: string, { p_provider }: { p_provider: string }) => ({
      abortSignal: async () => {
        const used = (usage.get(p_provider) ?? 0) + 1;
        usage.set(p_provider, used);
        return { data: used, error: null };
      },
    }),
  }),
}));

const { GET: transit } = await import("@/src/app/api/transit/route");
const { resetApiCache } = await import("@/src/lib/api-cache");

const query = new NextRequest("http://localhost/api/transit?fromLat=48.8809&fromLng=2.3553&toLat=48.8388&toLng=2.3786");

afterEach(() => {
  vi.unstubAllGlobals();
  resetApiCache();
  usage.clear();
});

it("les accès urbains comptent dans le quota SNCF et laissent de la marge aux trains", async () => {
  const request = vi.fn(async () => Response.json({ error: { id: "no_solution" } }));
  vi.stubGlobal("fetch", request);
  usage.set("sncf", 8);
  expect((await transit(query)).status).toBe(503);
  expect(request).not.toHaveBeenCalled();
  expect(usage.get("sncf")).toBe(9);
});

it("interroge SNCF tant que le quota partagé n’est pas atteint", async () => {
  const request = vi.fn(async () => Response.json({ error: { id: "no_solution" } }));
  vi.stubGlobal("fetch", request);
  expect((await transit(query)).status).toBe(200);
  expect(request).toHaveBeenCalledTimes(1);
  expect(usage.get("sncf")).toBe(1);
  expect(usage.get("sncf-transit")).toBe(1);
});
