import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/src/lib/posthog-logs", () => ({ logApiDegraded: vi.fn() }));
// No Supabase in unit tests: the cache must work in memory only.
vi.mock("@/src/lib/supabase/server", () => ({
  getSupabaseAdmin: () => {
    throw new Error("not configured");
  },
}));

import { cached, resetApiCache, UpstreamUnavailableError } from "@/src/lib/api-cache";
import { logApiDegraded } from "@/src/lib/posthog-logs";

const MIN = 60_000;
const base = { provider: "sncf" as const, key: "k", ttlMs: 10 * MIN, staleMs: 60 * MIN };

describe("api-cache", () => {
  beforeEach(() => {
    resetApiCache();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-12T10:00:00Z"));
    vi.mocked(logApiDegraded).mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it("calls the provider once, then serves the cached value", async () => {
    const fetcher = vi.fn().mockResolvedValue(["a"]);
    expect(await cached({ ...base, fetcher })).toEqual({ data: ["a"], status: "miss" });
    expect(await cached({ ...base, fetcher })).toEqual({ data: ["a"], status: "hit" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("shares one upstream call between concurrent identical requests", async () => {
    const fetcher = vi.fn().mockResolvedValue(["a"]);
    await Promise.all([cached({ ...base, fetcher }), cached({ ...base, fetcher }), cached({ ...base, fetcher })]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("refetches once the entry expired", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(["old"]).mockResolvedValueOnce(["new"]);
    await cached({ ...base, fetcher });
    vi.advanceTimersByTime(11 * MIN);
    expect(await cached({ ...base, fetcher })).toEqual({ data: ["new"], status: "miss" });
  });

  it("serves the expired copy when the provider fails", async () => {
    await cached({ ...base, fetcher: async () => ["old"] });
    vi.advanceTimersByTime(11 * MIN);
    const res = await cached({ ...base, fetcher: () => Promise.reject(new Error("429")) });
    expect(res).toEqual({ data: ["old"], status: "stale" });
    expect(logApiDegraded).toHaveBeenCalledWith("sncf", "error", true);
  });

  it("does not serve a copy older than staleMs", async () => {
    await cached({ ...base, fetcher: async () => ["old"] });
    vi.advanceTimersByTime(71 * MIN);
    await expect(cached({ ...base, fetcher: () => Promise.reject(new Error("500")) })).rejects.toBeInstanceOf(
      UpstreamUnavailableError
    );
  });

  it("never stores an empty result", async () => {
    const fetcher = vi.fn().mockResolvedValue([]);
    await cached({ ...base, fetcher });
    await cached({ ...base, fetcher });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("opens the circuit after 3 failures and stops calling the provider", async () => {
    const failing = vi.fn().mockRejectedValue(new Error("503"));
    for (let i = 0; i < 3; i++) {
      await expect(cached({ ...base, key: `k${i}`, fetcher: failing })).rejects.toThrow();
    }
    await expect(cached({ ...base, key: "other", fetcher: failing })).rejects.toMatchObject({ reason: "circuit_open" });
    expect(failing).toHaveBeenCalledTimes(3);

    vi.advanceTimersByTime(MIN + 1);
    const ok = vi.fn().mockResolvedValue(["back"]);
    expect(await cached({ ...base, key: "other", fetcher: ok })).toEqual({ data: ["back"], status: "miss" });
  });

  it("keeps providers independent", async () => {
    const failing = vi.fn().mockRejectedValue(new Error("503"));
    for (let i = 0; i < 3; i++) await cached({ ...base, key: `k${i}`, fetcher: failing }).catch(() => {});
    const ok = vi.fn().mockResolvedValue(["hotel"]);
    expect(await cached({ ...base, provider: "liteapi", fetcher: ok })).toEqual({ data: ["hotel"], status: "miss" });
  });

  it("counts a nested failure on the same provider once (one request does not open the breaker)", async () => {
    const failing = vi.fn().mockRejectedValue(new Error("HTTP 503"));
    // Like a FlixBus quote: two inner city lookups, the outer call rethrows the inner error.
    const nested = () =>
      cached({
        ...base,
        key: "outer",
        fetcher: async () => {
          await cached({ ...base, key: "inner-a", fetcher: failing }).catch(() => {});
          return (await cached({ ...base, key: "inner-b", fetcher: failing })) as never;
        },
      });
    await expect(nested()).rejects.toBeInstanceOf(UpstreamUnavailableError);
    expect(failing).toHaveBeenCalledTimes(2);

    // Two upstream failures: the breaker (threshold 3) stays closed.
    const next = vi.fn().mockResolvedValue(["x"]);
    expect((await cached({ ...base, key: "after", fetcher: next })).status).toBe("miss");
  });

  it("passes the inner reason up instead of « error »", async () => {
    const ok = vi.fn().mockResolvedValue(["x"]);
    const failing = vi.fn().mockRejectedValue(new Error("HTTP 503"));
    for (const k of ["a", "b", "c"]) await cached({ ...base, key: k, fetcher: failing }).catch(() => {});
    const outer = cached({ ...base, key: "outer", fetcher: () => cached({ ...base, key: "inner", fetcher: ok }) });
    await expect(outer).rejects.toMatchObject({ reason: "circuit_open" });
  });
});
