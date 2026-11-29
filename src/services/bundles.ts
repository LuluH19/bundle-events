import type { BundleSnapshot, BundleRecord } from "@/src/types";

// Create a bundle from the current composition and return its public uuid.
export async function createBundle(data: BundleSnapshot): Promise<string> {
  const res = await fetch("/api/bundles", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ data }),
  });
  if (!res.ok) throw new Error(`createBundle failed: ${res.status}`);
  const json = (await res.json()) as { uuid: string };
  return json.uuid;
}

export const UPDATE_RETRY_DELAYS_MS = [1500, 5000];

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const latestSave = new Map<string, number>();
const lastSaved = new Map<string, string>();
let saveCounter = 0;
let lastStamp = 0;

function nextStamp(): number {
  lastStamp = Math.max(Date.now(), lastStamp + 1);
  return lastStamp;
}

// Persist the latest composition snapshot for an existing bundle.
export async function updateBundle(uuid: string, data: BundleSnapshot, delays: number[] = UPDATE_RETRY_DELAYS_MS): Promise<void> {
  const content = JSON.stringify(data);
  if (lastSaved.get(uuid) === content) return;
  const ticket = ++saveCounter;
  latestSave.set(uuid, ticket);
  const body = JSON.stringify({ data: { ...data, savedAt: nextStamp() } });
  for (let attempt = 0; ; attempt++) {
    if (attempt > 0 && latestSave.get(uuid) !== ticket) return;
    let status = 0;
    try {
      const res = await fetch(`/api/bundles/${uuid}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body });
      if (res.ok) {
        if (latestSave.get(uuid) === ticket) lastSaved.set(uuid, content);
        return;
      }
      status = res.status;
    } catch {
      status = 0;
    }
    const retryable = status === 0 || status >= 500;
    if (!retryable || attempt >= delays.length) throw new Error(`updateBundle failed: ${status || "network"}`);
    await wait(delays[attempt]);
  }
}

// Fetch a saved bundle by uuid. Returns null when it does not exist.
export async function fetchBundle(uuid: string): Promise<BundleRecord | null> {
  const res = await fetch(`/api/bundles/${uuid}`, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`fetchBundle failed: ${res.status}`);
  return (await res.json()) as BundleRecord;
}

export async function saveBundleEmail(
  uuid: string,
  email: string
): Promise<{ ok: boolean; link: string; sent: boolean; failed?: boolean }> {
  const res = await fetch(`/api/bundles/${uuid}/save`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error || `saveBundleEmail failed: ${res.status}`);
  }
  return json as { ok: boolean; link: string; sent: boolean; failed?: boolean };
}
