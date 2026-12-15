import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const consent = vi.hoisted(() => ({ identifyUser: vi.fn(), resetUser: vi.fn() }));
vi.mock("@/src/lib/consent", () => consent);

function stubSession(body: unknown, ok = true) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok, json: async () => body })),
  );
}

describe("session to PostHog identity", () => {
  beforeEach(() => {
    vi.resetModules();
    consent.identifyUser.mockClear();
    consent.resetUser.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("identifies the signed-in account by id only", async () => {
    stubSession({ available: true, user: { id: "user-uuid", email: "a@b.fr", pseudo: "Lulu" } });
    const { refreshSession } = await import("@/src/hooks/useCurrentUser");
    await refreshSession();
    expect(consent.identifyUser).toHaveBeenCalledWith("user-uuid");
    expect(consent.resetUser).not.toHaveBeenCalled();
  });

  it("resets when the session says signed out", async () => {
    stubSession({ available: true, user: null });
    const { refreshSession } = await import("@/src/hooks/useCurrentUser");
    await refreshSession();
    expect(consent.resetUser).toHaveBeenCalledTimes(1);
    expect(consent.identifyUser).not.toHaveBeenCalled();
  });

  it("leaves the identity alone when the session cannot be read", async () => {
    stubSession({}, false);
    const { refreshSession } = await import("@/src/hooks/useCurrentUser");
    await refreshSession();
    stubSession({ available: false, user: null });
    await refreshSession();
    expect(consent.resetUser).not.toHaveBeenCalled();
    expect(consent.identifyUser).not.toHaveBeenCalled();
  });
});
