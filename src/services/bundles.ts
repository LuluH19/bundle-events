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

const pendingKey = (uuid: string) => `be-pending-save:${uuid}`;

function storage(): Storage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

function keepPending(uuid: string, data: BundleSnapshot) {
  try {
    storage()?.setItem(pendingKey(uuid), JSON.stringify(data));
  } catch {}
}

function readPending(uuid: string): BundleSnapshot | null {
  try {
    const raw = storage()?.getItem(pendingKey(uuid));
    return raw ? (JSON.parse(raw) as BundleSnapshot) : null;
  } catch {
    return null;
  }
}

function dropPending(uuid: string, savedAt: number) {
  try {
    if (readPending(uuid)?.savedAt === savedAt) storage()?.removeItem(pendingKey(uuid));
  } catch {}
}

// Persist the latest composition snapshot for an existing bundle.
export async function updateBundle(uuid: string, data: BundleSnapshot, delays: number[] = UPDATE_RETRY_DELAYS_MS): Promise<void> {
  const content = JSON.stringify(data);
  if (lastSaved.get(uuid) === content) return;
  const ticket = ++saveCounter;
  latestSave.set(uuid, ticket);
  const stamped = { ...data, savedAt: nextStamp() };
  const body = JSON.stringify({ data: stamped });
  keepPending(uuid, stamped);
  for (let attempt = 0; ; attempt++) {
    if (attempt > 0 && latestSave.get(uuid) !== ticket) return;
    let status = 0;
    try {
      const res = await fetch(`/api/bundles/${uuid}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body });
      if (res.ok) {
        if (latestSave.get(uuid) === ticket) lastSaved.set(uuid, content);
        dropPending(uuid, stamped.savedAt);
        return;
      }
      status = res.status;
    } catch {
      status = 0;
    }
    const retryable = status === 0 || status >= 500;
    if (!retryable) dropPending(uuid, stamped.savedAt);
    if (!retryable || attempt >= delays.length) throw new Error(`updateBundle failed: ${status || "network"}`);
    await wait(delays[attempt]);
  }
}

// Fetch a saved bundle by uuid. Returns null when it does not exist.
export async function fetchBundle(uuid: string): Promise<BundleRecord | null> {
  const res = await fetch(`/api/bundles/${uuid}`, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`fetchBundle failed: ${res.status}`);
  const record = (await res.json()) as BundleRecord;
  // A device whose clock runs late must still stamp its changes after the version it just read.
  lastStamp = Math.max(lastStamp, record.data?.savedAt ?? 0);
  const pending = readPending(uuid);
  if (!pending?.savedAt) return record;
  if (pending.savedAt > (record.data?.savedAt ?? 0)) return { ...record, data: pending };
  dropPending(uuid, pending.savedAt);
  return record;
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
