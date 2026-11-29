import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchBundle, updateBundle } from "@/src/services/bundles";
import { emptySnapshot } from "@/src/types";

let n = 0;
const nextUuid = () => `7a1c2d3e-4f5a-4b6c-8d9e-${String(++n).padStart(12, "0")}`;
const record = (uuid: string, data: object) =>
  new Response(JSON.stringify({ uuid, data, created_at: "", updated_at: "" }), { status: 200 });

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
    get size() {
      return items.size;
    },
  };
}

let store: ReturnType<typeof memoryStorage>;

beforeEach(() => {
  store = memoryStorage();
  vi.stubGlobal("sessionStorage", store);
});

afterEach(() => vi.unstubAllGlobals());

describe("a save still on its way when the page reloads", () => {
  it("comes back on load when the stored trip is older", async () => {
    const uuid = nextUuid();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("aborted")));
    await updateBundle(uuid, { ...emptySnapshot(), booked: { hotel: true } }, []).catch(() => {});
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(record(uuid, { ...emptySnapshot(), booked: {}, savedAt: 1 })));
    const loaded = await fetchBundle(uuid);
    expect(loaded?.data.booked).toEqual({ hotel: true });
  });

  it("is forgotten once the server has it", async () => {
    const uuid = nextUuid();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('{"ok":true}', { status: 200 })));
    await updateBundle(uuid, { ...emptySnapshot(), booked: { hotel: true } }, []);
    expect(store.size).toBe(0);
  });

  it("gives way to a newer trip saved elsewhere", async () => {
    const uuid = nextUuid();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("aborted")));
    await updateBundle(uuid, { ...emptySnapshot(), booked: { hotel: true } }, []).catch(() => {});
    const later = Date.now() + 60_000;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(record(uuid, { ...emptySnapshot(), booked: {}, savedAt: later })));
    const loaded = await fetchBundle(uuid);
    expect(loaded?.data.booked).toEqual({});
    expect(store.size).toBe(0);
  });

  it("is dropped when the server refuses it", async () => {
    const uuid = nextUuid();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('{"error":"x"}', { status: 400 })));
    await updateBundle(uuid, emptySnapshot(), []).catch(() => {});
    expect(store.size).toBe(0);
  });
});
