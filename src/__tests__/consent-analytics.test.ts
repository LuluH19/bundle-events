import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const posthogMock = {
  __loaded: false,
  init: vi.fn(() => {
    posthogMock.__loaded = true;
  }),
  opt_in_capturing: vi.fn(),
  opt_out_capturing: vi.fn(),
  reset: vi.fn(),
  capture: vi.fn(),
  captureException: vi.fn(),
};

vi.mock("posthog-js", () => ({
  default: posthogMock,
}));

describe("lazy PostHog consent wrapper", () => {
  const originalToken = process.env.POSTHOG_PROJECT_TOKEN;
  const originalHost = process.env.POSTHOG_HOST;

  beforeEach(() => {
    vi.resetModules();
    posthogMock.__loaded = false;
    posthogMock.init.mockClear();
    posthogMock.opt_in_capturing.mockClear();
    posthogMock.opt_out_capturing.mockClear();
    posthogMock.reset.mockClear();
    posthogMock.capture.mockClear();
    posthogMock.captureException.mockClear();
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
