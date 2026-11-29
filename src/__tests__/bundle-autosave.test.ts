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

  it("stamps every save so the server can drop an older one", async () => {
    const uuid = nextUuid();
    const fetchMock = vi.fn().mockResolvedValue(reply(200));
    vi.stubGlobal("fetch", fetchMock);
    await Promise.all(["a", "b", "c"].map((checkin) => updateBundle(uuid, { ...emptySnapshot(), checkin }, [0])));
    const stamps = fetchMock.mock.calls.map((call) => JSON.parse(call[1].body).data.savedAt as number);
    expect(sentCheckins(fetchMock)).toEqual(["a", "b", "c"]);
    expect(stamps[0]).toBeLessThan(stamps[1]);
    expect(stamps[1]).toBeLessThan(stamps[2]);
  });

  it("sends a change right away, even while an older save is still slow", async () => {
    const uuid = nextUuid();
    const started: string[] = [];
    const fetchMock = vi.fn().mockImplementation(async (_url: string, init: { body: string }) => {
      const checkin = JSON.parse(init.body).data.checkin;
      started.push(checkin);
      await new Promise((r) => setTimeout(r, checkin === "slow" ? 40 : 1));
      return reply(200);
    });
    vi.stubGlobal("fetch", fetchMock);
    const slow = updateBundle(uuid, { ...emptySnapshot(), checkin: "slow" }, [0]);
    await new Promise((r) => setTimeout(r, 2));
    await updateBundle(uuid, { ...emptySnapshot(), checkin: "booked" }, [0]);
    expect(started).toEqual(["slow", "booked"]);
    await slow;
  });

  it("does not resend an unchanged snapshot", async () => {
    const uuid = nextUuid();
    const fetchMock = vi.fn().mockResolvedValue(reply(200));
    vi.stubGlobal("fetch", fetchMock);
    await updateBundle(uuid, { ...emptySnapshot(), checkin: "d" }, [0]);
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
