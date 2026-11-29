import { afterEach, describe, expect, it, vi } from "vitest";
import { updateBundle } from "@/src/services/bundles";
import { emptySnapshot } from "@/src/types";

const UUID = "3f2b8c1e-4d5a-4b6c-9e8f-0a1b2c3d4e5f";
const reply = (status: number) => new Response(status < 300 ? '{"ok":true}' : '{"error":"x"}', { status });

afterEach(() => vi.unstubAllGlobals());

describe("updateBundle", () => {
  it("retries after a server error and succeeds", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(reply(500)).mockResolvedValueOnce(reply(200));
    vi.stubGlobal("fetch", fetchMock);
    await expect(updateBundle(UUID, emptySnapshot(), [0, 0])).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries after a network error", async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValueOnce(reply(200));
    vi.stubGlobal("fetch", fetchMock);
    await updateBundle(UUID, emptySnapshot(), [0]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry a refused snapshot", async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(400));
    vi.stubGlobal("fetch", fetchMock);
    await expect(updateBundle(UUID, emptySnapshot(), [0, 0])).rejects.toThrow("400");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("drops the retry when a newer save has started", async () => {
    let first = true;
    const fetchMock = vi.fn().mockImplementation(async () => {
      if (first) {
        first = false;
        return reply(500);
      }
      return reply(200);
    });
    vi.stubGlobal("fetch", fetchMock);
    const old = updateBundle(UUID, emptySnapshot(), [20]);
    await new Promise((r) => setTimeout(r, 5));
    await updateBundle(UUID, { ...emptySnapshot(), checkin: "2026-12-19" }, [0]);
    await old;
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).data.checkin).toBe("2026-12-19");
  });

  it("gives up after the last retry", async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(503));
    vi.stubGlobal("fetch", fetchMock);
    await expect(updateBundle(UUID, emptySnapshot(), [0, 0])).rejects.toThrow("503");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
