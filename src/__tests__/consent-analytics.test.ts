import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const posthogMock = {
  __loaded: false,
  distinctId: "anon-1",
  identified: false,
  // PostHog's stored opt-out (__ph_opt_in_out_*), shared by every tab.
  optedOut: false,
  heatmaps: { getAndClearBuffer: vi.fn() },
  sessionRecording: { startIfEnabledOrStop: vi.fn() },
  init: vi.fn(() => {
    posthogMock.__loaded = true;
  }),
  opt_in_capturing: vi.fn(() => {
    posthogMock.optedOut = false;
  }),
  opt_out_capturing: vi.fn(() => {
    posthogMock.optedOut = true;
  }),
  has_opted_out_capturing: vi.fn(() => posthogMock.optedOut),
  reset: vi.fn(() => {
    posthogMock.distinctId = "anon-2";
    posthogMock.identified = false;
    posthogMock.optedOut = false;
  }),
  identify: vi.fn((id: string) => {
    posthogMock.distinctId = id;
    posthogMock.identified = true;
  }),
  get_distinct_id: vi.fn(() => posthogMock.distinctId),
  _isIdentified: vi.fn(() => posthogMock.identified),
  capture: vi.fn(),
  captureException: vi.fn(),
};

const flush = () => new Promise((r) => setTimeout(r, 10));

vi.mock("posthog-js", () => ({
  default: posthogMock,
}));

describe("lazy PostHog consent wrapper", () => {
  const originalToken = process.env.POSTHOG_PROJECT_TOKEN;
  const originalHost = process.env.POSTHOG_HOST;

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    posthogMock.__loaded = false;
    posthogMock.distinctId = "anon-1";
    posthogMock.identified = false;
    posthogMock.optedOut = false;
    process.env.POSTHOG_PROJECT_TOKEN = "phc_test_token";
    process.env.POSTHOG_HOST = "https://eu.i.posthog.com";
  });

  afterEach(() => {
    if (originalToken === undefined) delete process.env.POSTHOG_PROJECT_TOKEN;
    else process.env.POSTHOG_PROJECT_TOKEN = originalToken;
    if (originalHost === undefined) delete process.env.POSTHOG_HOST;
    else process.env.POSTHOG_HOST = originalHost;
  });

  it("ignores captureEvent and captureException when consent has not been granted", async () => {
    const { captureEvent, captureException } = await import("@/src/lib/consent");
    captureEvent("venue_selected", { source: "search" });
    captureException(new Error("boom"));
    await new Promise((r) => setTimeout(r, 10));
    expect(posthogMock.init).not.toHaveBeenCalled();
    expect(posthogMock.capture).not.toHaveBeenCalled();
    expect(posthogMock.captureException).not.toHaveBeenCalled();
  });

  it("loads PostHog lazily on startAnalytics and flushes queued events", async () => {
    const { captureEvent, captureException, startAnalytics } = await import("@/src/lib/consent");
    startAnalytics();
    captureEvent("departure_selected", { source: "search" });
    captureException(new Error("queued"));
    await new Promise((r) => setTimeout(r, 10));

    expect(posthogMock.init).toHaveBeenCalledTimes(1);
    expect(posthogMock.capture).toHaveBeenCalledWith("departure_selected", { source: "search" });
    expect(posthogMock.captureException).toHaveBeenCalledTimes(1);

    captureEvent("dates_selected", { nights: 2 });
    expect(posthogMock.capture).toHaveBeenCalledWith("dates_selected", { nights: 2 });
  });

  it("cancels pending init and opts out on stopAnalytics", async () => {
    const { captureEvent, startAnalytics, stopAnalytics } = await import("@/src/lib/consent");
    vi.stubGlobal("document", { cookie: "" });
    startAnalytics();
    await new Promise((r) => setTimeout(r, 10));
    expect(posthogMock.__loaded).toBe(true);

    stopAnalytics();
    expect(posthogMock.opt_out_capturing).toHaveBeenCalledTimes(1);
    expect(posthogMock.reset).toHaveBeenCalledTimes(1);
    // reset() clears the stored opt-out, so it has to run first.
    expect(posthogMock.reset.mock.invocationCallOrder[0]).toBeLessThan(posthogMock.opt_out_capturing.mock.invocationCallOrder[0]);

    // Calling startAnalytics again re-opts in without re-running init
    startAnalytics();
    await new Promise((r) => setTimeout(r, 10));
    expect(posthogMock.init).toHaveBeenCalledTimes(1);
    expect(posthogMock.opt_in_capturing).toHaveBeenCalledTimes(1);

    captureEvent("bundle_shared");
    expect(posthogMock.capture).toHaveBeenCalledWith("bundle_shared", undefined);
    vi.unstubAllGlobals();
  });
});

describe("PostHog user identification", () => {
  const originalToken = process.env.POSTHOG_PROJECT_TOKEN;
  const originalHost = process.env.POSTHOG_HOST;

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    posthogMock.__loaded = false;
    posthogMock.distinctId = "anon-1";
    posthogMock.identified = false;
    posthogMock.optedOut = false;
    process.env.POSTHOG_PROJECT_TOKEN = "phc_test_token";
    process.env.POSTHOG_HOST = "https://eu.i.posthog.com";
    vi.stubGlobal("document", { cookie: "" });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalToken === undefined) delete process.env.POSTHOG_PROJECT_TOKEN;
    else process.env.POSTHOG_PROJECT_TOKEN = originalToken;
    if (originalHost === undefined) delete process.env.POSTHOG_HOST;
    else process.env.POSTHOG_HOST = originalHost;
  });

  const USER_ID = "4f1c2b9e-7a35-4d0e-9c1b-2f6a8e3d5b70";

  it("ignores identifyUser without consent", async () => {
    const { identifyUser } = await import("@/src/lib/consent");
    identifyUser(USER_ID);
    await flush();
    expect(posthogMock.init).not.toHaveBeenCalled();
    expect(posthogMock.identify).not.toHaveBeenCalled();
  });

  it("queues identifyUser while PostHog loads and runs it after init", async () => {
    const { identifyUser, startAnalytics } = await import("@/src/lib/consent");
    startAnalytics();
    identifyUser(USER_ID);
    expect(posthogMock.identify).not.toHaveBeenCalled();
    await flush();
    expect(posthogMock.init).toHaveBeenCalledTimes(1);
    expect(posthogMock.identify).toHaveBeenCalledTimes(1);
    expect(posthogMock.init.mock.invocationCallOrder[0]).toBeLessThan(posthogMock.identify.mock.invocationCallOrder[0]);
  });

  it("identifies a user who signed in before granting consent", async () => {
    const { identifyUser, startAnalytics } = await import("@/src/lib/consent");
    identifyUser(USER_ID);
    startAnalytics();
    await flush();
    expect(posthogMock.identify).toHaveBeenCalledWith(USER_ID);
  });

  it("calls identify immediately once PostHog is loaded, and only once per user", async () => {
    const { identifyUser, startAnalytics } = await import("@/src/lib/consent");
    startAnalytics();
    await flush();
    identifyUser(USER_ID);
    expect(posthogMock.identify).toHaveBeenCalledTimes(1);
    identifyUser(USER_ID);
    identifyUser(USER_ID);
    expect(posthogMock.identify).toHaveBeenCalledTimes(1);
    expect(posthogMock.reset).not.toHaveBeenCalled();
  });

  it("does not identify again when PostHog already holds this user from an earlier page", async () => {
    posthogMock.distinctId = USER_ID;
    posthogMock.identified = true;
    const { identifyUser, startAnalytics } = await import("@/src/lib/consent");
    startAnalytics();
    identifyUser(USER_ID);
    await flush();
    expect(posthogMock.identify).not.toHaveBeenCalled();
    expect(posthogMock.reset).not.toHaveBeenCalled();
  });

  it("resets before identifying a different account on the same browser", async () => {
    posthogMock.distinctId = "other-account";
    posthogMock.identified = true;
    const { identifyUser, startAnalytics } = await import("@/src/lib/consent");
    startAnalytics();
    identifyUser(USER_ID);
    await flush();
    expect(posthogMock.reset).toHaveBeenCalledTimes(1);
    expect(posthogMock.identify).toHaveBeenCalledWith(USER_ID);
    expect(posthogMock.reset.mock.invocationCallOrder[0]).toBeLessThan(posthogMock.identify.mock.invocationCallOrder[0]);
  });

  it("does not touch the identity before the session is known", async () => {
    posthogMock.distinctId = USER_ID;
    posthogMock.identified = true;
    const { startAnalytics } = await import("@/src/lib/consent");
    startAnalytics();
    await flush();
    expect(posthogMock.reset).not.toHaveBeenCalled();
    expect(posthogMock.identify).not.toHaveBeenCalled();
  });

  it("calls reset on sign-out", async () => {
    const { identifyUser, resetUser, startAnalytics } = await import("@/src/lib/consent");
    startAnalytics();
    await flush();
    identifyUser(USER_ID);
    resetUser();
    expect(posthogMock.reset).toHaveBeenCalledTimes(1);
    expect(posthogMock.identified).toBe(false);
    resetUser();
    expect(posthogMock.reset).toHaveBeenCalledTimes(1);
  });

  it("resets a stale identity when the session says signed out", async () => {
    posthogMock.distinctId = USER_ID;
    posthogMock.identified = true;
    const { resetUser, startAnalytics } = await import("@/src/lib/consent");
    startAnalytics();
    resetUser();
    await flush();
    expect(posthogMock.reset).toHaveBeenCalledTimes(1);
    expect(posthogMock.identify).not.toHaveBeenCalled();
  });

  it("does not reset an anonymous visitor when the session says signed out", async () => {
    const { resetUser, startAnalytics } = await import("@/src/lib/consent");
    startAnalytics();
    await flush();
    resetUser();
    expect(posthogMock.reset).not.toHaveBeenCalled();
  });

  it("cancels a queued identify when the user signs out before PostHog loads", async () => {
    const { identifyUser, resetUser, startAnalytics } = await import("@/src/lib/consent");
    startAnalytics();
    identifyUser(USER_ID);
    resetUser();
    await flush();
    expect(posthogMock.identify).not.toHaveBeenCalled();
  });

  it("resets on stopAnalytics and identifies again when consent comes back", async () => {
    const { identifyUser, startAnalytics, stopAnalytics } = await import("@/src/lib/consent");
    startAnalytics();
    identifyUser(USER_ID);
    await flush();
    expect(posthogMock.identify).toHaveBeenCalledTimes(1);

    stopAnalytics();
    expect(posthogMock.reset).toHaveBeenCalledTimes(1);
    expect(posthogMock.opt_out_capturing).toHaveBeenCalledTimes(1);
    identifyUser(USER_ID);
    expect(posthogMock.identify).toHaveBeenCalledTimes(1);

    startAnalytics();
    await flush();
    expect(posthogMock.identify).toHaveBeenCalledTimes(2);
  });

  it("sends the account id only, with no person properties", async () => {
    const { identifyUser, startAnalytics } = await import("@/src/lib/consent");
    startAnalytics();
    await flush();
    identifyUser(USER_ID);
    expect(posthogMock.identify).toHaveBeenCalledWith(USER_ID);
    for (const call of posthogMock.identify.mock.calls) expect(call).toHaveLength(1);
    expect(JSON.stringify(posthogMock.identify.mock.calls)).not.toMatch(/@|email|pseudo/i);
  });

  it("drops captures after consent is withdrawn", async () => {
    const { captureEvent, startAnalytics, stopAnalytics } = await import("@/src/lib/consent");
    startAnalytics();
    await flush();
    stopAnalytics();
    captureEvent("venue_selected", { source: "search" });
    expect(posthogMock.capture).not.toHaveBeenCalled();
  });
});

describe("consent withdrawal and payload privacy", () => {
  const originalToken = process.env.POSTHOG_PROJECT_TOKEN;
  const originalHost = process.env.POSTHOG_HOST;

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    posthogMock.__loaded = false;
    posthogMock.distinctId = "anon-1";
    posthogMock.identified = false;
    posthogMock.optedOut = false;
    process.env.POSTHOG_PROJECT_TOKEN = "phc_test_token";
    process.env.POSTHOG_HOST = "https://eu.i.posthog.com";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalToken === undefined) delete process.env.POSTHOG_PROJECT_TOKEN;
    else process.env.POSTHOG_PROJECT_TOKEN = originalToken;
    if (originalHost === undefined) delete process.env.POSTHOG_HOST;
    else process.env.POSTHOG_HOST = originalHost;
  });

  function fakeStorage(entries: Record<string, string>) {
    const store: Record<string, string> = { ...entries };
    Object.defineProperty(store, "removeItem", { enumerable: false, value: (key: string) => delete store[key] });
    return store;
  }

  it("turns PostHog storage off on opt-out", async () => {
    vi.stubGlobal("document", { cookie: "" });
    const { startAnalytics } = await import("@/src/lib/consent");
    startAnalytics();
    await flush();
    const config = (posthogMock.init.mock.calls[0] as unknown as [string, Record<string, unknown>])[1];
    expect(config.opt_out_persistence_by_default).toBe(true);
    // Heatmap page keys and replay URLs are masked by the SDK, not by before_send.
    expect(config.mask_personal_data_properties).toBe(true);
    expect(config.custom_personal_data_properties).toEqual(["jeton", "email"]);
  });

  it("opts back in after a reload when PostHog still stores an earlier refusal", async () => {
    vi.stubGlobal("document", { cookie: "" });
    posthogMock.optedOut = true;
    const { identifyUser, startAnalytics } = await import("@/src/lib/consent");
    identifyUser("user-uuid");
    startAnalytics();
    await flush();
    expect(posthogMock.opt_in_capturing).toHaveBeenCalledWith({ captureEventName: false });
    expect(posthogMock.identify).toHaveBeenCalledWith("user-uuid");
  });

  it("clears PostHog's stored refusal before init when consent is granted again", async () => {
    vi.stubGlobal("document", { cookie: "" });
    const storage = fakeStorage({ __ph_opt_in_out_phc_test_token: "0", __ph_opt_in_out_other: "0" });
    vi.stubGlobal("localStorage", storage);
    let keyAtInit: string | undefined;
    posthogMock.init.mockImplementationOnce(() => {
      keyAtInit = storage.__ph_opt_in_out_phc_test_token;
      posthogMock.__loaded = true;
    });
    const { startAnalytics } = await import("@/src/lib/consent");
    startAnalytics();
    await flush();
    expect(keyAtInit).toBeUndefined();
    expect(storage.__ph_opt_in_out_other).toBe("0");
  });

  it("does not opt in after init when PostHog holds no refusal", async () => {
    vi.stubGlobal("document", { cookie: "" });
    const { startAnalytics } = await import("@/src/lib/consent");
    startAnalytics();
    await flush();
    expect(posthogMock.opt_in_capturing).not.toHaveBeenCalled();
  });

  it("never resets the identity while opted out, so another tab's refusal stays stored", async () => {
    vi.stubGlobal("document", { cookie: "" });
    posthogMock.distinctId = "user-uuid";
    posthogMock.identified = true;
    const { resetUser, identifyUser, startAnalytics } = await import("@/src/lib/consent");
    startAnalytics();
    await flush();
    posthogMock.optedOut = true; // consent withdrawn in another tab
    resetUser();
    identifyUser("other-uuid");
    expect(posthogMock.reset).not.toHaveBeenCalled();
    expect(posthogMock.identify).not.toHaveBeenCalled();
    expect(posthogMock.optedOut).toBe(true);
  });

  it("drops heatmap data buffered while consent was withdrawn", async () => {
    vi.stubGlobal("document", { cookie: "" });
    const { startAnalytics, stopAnalytics } = await import("@/src/lib/consent");
    startAnalytics();
    await flush();
    stopAnalytics();
    expect(posthogMock.heatmaps.getAndClearBuffer).toHaveBeenCalledTimes(1);
    // Stops the replay recorder once opted out, so nothing recorded during the refusal is kept.
    expect(posthogMock.sessionRecording.startIfEnabledOrStop).toHaveBeenCalledTimes(1);
    expect(posthogMock.opt_out_capturing.mock.invocationCallOrder[0]).toBeLessThan(
      posthogMock.sessionRecording.startIfEnabledOrStop.mock.invocationCallOrder[0],
    );
    startAnalytics();
    await flush();
    expect(posthogMock.heatmaps.getAndClearBuffer).toHaveBeenCalledTimes(2);
    expect(posthogMock.heatmaps.getAndClearBuffer.mock.invocationCallOrder[1]).toBeLessThan(
      posthogMock.opt_in_capturing.mock.invocationCallOrder[0],
    );
  });

  it("keeps PostHog's opt-out record and removes the rest of its storage on stopAnalytics", async () => {
    const storage = fakeStorage({
      __ph_opt_in_out_phc_test_token: "0",
      ph_phc_test_token_posthog: "{}",
      __ph_other: "1",
      "be-other": "kept",
    });
    const session = fakeStorage({ ph_phc_test_token_window_id: "w1", ph_phc_test_token_primary_window_exists: "1", other: "kept" });
    const writes: string[] = [];
    vi.stubGlobal("localStorage", storage);
    vi.stubGlobal("sessionStorage", session);
    vi.stubGlobal("window", { location: { hostname: "www.bundleevent.me" } });
    vi.stubGlobal("document", {
      get cookie() {
        return "ph_phc_test_token_posthog=abc; be-consent=v2";
      },
      set cookie(value: string) {
        writes.push(value);
      },
    });
    const { stopAnalytics } = await import("@/src/lib/consent");
    stopAnalytics();
    expect(Object.keys(storage).sort()).toEqual(["__ph_opt_in_out_phc_test_token", "be-other"]);
    expect(Object.keys(session)).toEqual(["other"]);
    expect(writes).toContain("ph_phc_test_token_posthog=; Max-Age=0; Path=/");
    expect(writes).toContain("ph_phc_test_token_posthog=; Max-Age=0; Path=/; Domain=.bundleevent.me");
    expect(writes.some((w) => w.startsWith("be-consent"))).toBe(false);
  });

  it("masks login tokens and e-mails in event and person properties", async () => {
    vi.stubGlobal("document", { cookie: "" });
    const { startAnalytics } = await import("@/src/lib/consent");
    startAnalytics();
    await flush();
    const config = (posthogMock.init.mock.calls[0] as unknown as [string, { before_send: (e: unknown) => unknown }])[1];
    const url = "https://bundleevent.me/inscription/finaliser?jeton=secret123&email=a%40b.fr";
    const sent = config.before_send({
      event: "$identify",
      properties: { $current_url: url, $session_entry_url: url, $pathname: "/inscription/finaliser" },
      $set: { $current_url: url },
      $set_once: { $initial_current_url: url, $initial_referrer: url },
    });
    const json = JSON.stringify(sent);
    expect(json).not.toContain("secret123");
    expect(json).not.toContain("a%40b.fr");
    expect(json).toContain("jeton=masque");
    expect(json).toContain("/inscription/finaliser");
  });
});
