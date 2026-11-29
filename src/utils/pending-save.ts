import { isUuid } from "@/src/utils/uuid";

const KEY = "be-pending-save";

export function rememberPendingSave(uuid: string) {
  try {
    window.localStorage.setItem(KEY, uuid);
  } catch {}
}

export function takePendingSave(): string | null {
  try {
    const uuid = window.localStorage.getItem(KEY);
    window.localStorage.removeItem(KEY);
    return isUuid(uuid) ? uuid : null;
  } catch {
    return null;
  }
}
