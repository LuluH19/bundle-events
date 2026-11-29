import { afterEach, describe, expect, it, vi } from "vitest";
import { updateBundle } from "@/src/services/bundles";
import { emptySnapshot } from "@/src/types";

let n = 0;
const nextUuid = () => `3f2b8c1e-4d5a-4b6c-9e8f-${String(++n).padStart(12, "0")}`;
const reply = (status: number) => new Response(status < 300 ? '{"ok":true}' : '{"error":"x"}', { status });
const sentCheckins = (fetchMock: ReturnType<typeof vi.fn>) => fetchMock.mock.calls.map((c) => JSON.parse(c[1].body).data.checkin);

afterEach(() => vi.unstubAllGlobals());

describe("updateBundle", () => {
  it("retries after a server error and succeeds", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(reply(500)).mockResolvedValueOnce(reply(200));
    vi.stubGlobal("fetch", fetchMock);
    await expect(updateBundle(nextUuid(), emptySnapshot(), [0, 0])).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries after a network error", async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValueOnce(reply(200));
    vi.stubGlobal("fetch", fetchMock);
    await updateBundle(nextUuid(), emptySnapshot(), [0]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry a refused snapshot", async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(400));
    vi.stubGlobal("fetch", fetchMock);
    await expect(updateBundle(nextUuid(), emptySnapshot(), [0, 0])).rejects.toThrow("400");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("drops the retry when a newer save has started", async () => {
    const uuid = nextUuid();
    let first = true;
    const fetchMock = vi.fn().mockImplementation(async () => {
      if (first) {
        first = false;
        return reply(500);
      }
      return reply(200);
    });
    vi.stubGlobal("fetch", fetchMock);
    const old = updateBundle(uuid, emptySnapshot(), [20]);
    await new Promise((r) => setTimeout(r, 5));
    await updateBundle(uuid, { ...emptySnapshot(), checkin: "2026-12-19" }, [0]);
    await old;
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sentCheckins(fetchMock)[1]).toBe("2026-12-19");
  });

  it("sends one save at a time, so a slow old save never lands after a newer one", async () => {
    const uuid = nextUuid();
    const order: string[] = [];
    const fetchMock = vi.fn().mockImplementation(async (_url: string, init: { body: string }) => {
      const checkin = JSON.parse(init.body).data.checkin;
      order.push(`start ${checkin}`);
      await new Promise((r) => setTimeout(r, checkin === "a" ? 30 : 1));
      order.push(`end ${checkin}`);
      return reply(200);
    });
    vi.stubGlobal("fetch", fetchMock);
    const a = updateBundle(uuid, { ...emptySnapshot(), checkin: "a" }, [0]);
    await new Promise((r) => setTimeout(r, 2));
    const b = updateBundle(uuid, { ...emptySnapshot(), checkin: "b" }, [0]);
    await Promise.all([a, b]);
    expect(order).toEqual(["start a", "end a", "start b", "end b"]);
  });

  it("skips queued saves that a newer one replaced, and unchanged snapshots", async () => {
    const uuid = nextUuid();
    const fetchMock = vi.fn().mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 10));
      return reply(200);
    });
    vi.stubGlobal("fetch", fetchMock);
    const saves = ["a", "b", "c", "d"].map((checkin) => updateBundle(uuid, { ...emptySnapshot(), checkin }, [0]));
    await Promise.all(saves);
    expect(sentCheckins(fetchMock)).toEqual(["d"]);
    await updateBundle(uuid, { ...emptySnapshot(), checkin: "d" }, [0]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("gives up after the last retry", async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(503));
    vi.stubGlobal("fetch", fetchMock);
    await expect(updateBundle(nextUuid(), emptySnapshot(), [0, 0])).rejects.toThrow("503");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
