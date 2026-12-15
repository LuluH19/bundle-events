// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import BundleBuilder from "@/src/components/BundleBuilder";
import { captureEvent } from "@/src/lib/consent";
import { fetchBundle, updateBundle } from "@/src/services/bundles";
import { computeOptions } from "@/src/services/travel";
import { readTripCache } from "@/src/utils/trip-cache";
import { isGeolocationGranted } from "@/src/utils/geolocation";
import { emptySnapshot, type BundleRecord, type HomeViewProps, type RouteOption } from "@/src/types";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/src/components/LoadingScreen", () => ({ LoadingScreen: () => null }));
vi.mock("@/src/components/views/TripView", () => ({ TripView: () => null }));
vi.mock("@/src/services/prices", () => ({ quoteOptions: async (options: RouteOption[]) => options }));
vi.mock("@/src/components/views/HomeView", () => ({
  HomeView: ({ departure, venue, onCompose }: HomeViewProps) => (
    <button onClick={onCompose}>{departure?.name} → {venue?.name}</button>
  ),
}));
vi.mock("@/src/lib/consent", () => ({ captureEvent: vi.fn() }));
vi.mock("@/src/hooks/useCurrentUser", () => ({
  useSession: () => ({ user: { home: { label: "Bordeaux", address: "Bordeaux", coords: { lat: 44, lng: -0.5 } } } }),
}));
vi.mock("@/src/utils/geolocation", () => ({ isGeolocationGranted: vi.fn() }));
vi.mock("@/src/services/bundles", () => ({ fetchBundle: vi.fn(), updateBundle: vi.fn() }));
vi.mock("@/src/services/travel", () => ({ computeOptions: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});

it("restores the saved departure and bookings before autofill and rebuilds an incomplete legacy route", async () => {
  vi.useFakeTimers();
  const pending = Promise.withResolvers<BundleRecord>();
  const train: RouteOption = {
    id: "train", mode: "train", price: 42, durationMin: 120, distanceKm: 400,
    route: { segments: [], totalDistanceKm: 400, totalDurationMinutes: 120, isMultimodal: false },
  };
  vi.mocked(fetchBundle).mockReturnValue(pending.promise);
  vi.mocked(updateBundle).mockResolvedValue(undefined);
  vi.mocked(isGeolocationGranted).mockResolvedValue(true);
  const routes = Promise.withResolvers<RouteOption[]>();
  vi.mocked(computeOptions).mockReturnValue(routes.promise);
  const page = render(<BundleBuilder uuid="legacy" step="home" header={null} footer={null} />, { reactStrictMode: true });
  await act(async () => { await vi.advanceTimersByTimeAsync(700); });
  expect(isGeolocationGranted).not.toHaveBeenCalled();
  expect(captureEvent).not.toHaveBeenCalled();
  expect(updateBundle).not.toHaveBeenCalled();

  const data = {
    ...emptySnapshot(),
    departure: { id: "dep", name: "Lyon", type: "departure" as const, coords: { lat: 45, lng: 4 } },
    venue: { id: "hall", name: "Paris", type: "venue" as const, coords: { lat: 48, lng: 2 } },
    checkin: "2099-05-01T10:00", checkout: "2099-05-01T21:00", booked: { outbound: true },
    outboundOption: { id: "train", mode: "train", price: 42 } as RouteOption,
  };
  await act(async () => pending.resolve({ uuid: "legacy", data, created_at: "", updated_at: "" }));
  await act(async () => { await vi.dynamicImportSettled(); });
  expect(screen.getByText("Lyon → Paris")).toBeTruthy();
  expect(isGeolocationGranted).not.toHaveBeenCalled();
  expect(captureEvent).toHaveBeenCalledExactlyOnceWith("bundle_opened", { step: "home", round_trip: true });
  act(() => vi.advanceTimersByTime(700));
  expect(updateBundle).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button"));
  expect(router.push).toHaveBeenCalledWith("/legacy/voyage");
  expect(updateBundle).not.toHaveBeenCalled();
  expect(readTripCache("legacy")).toMatchObject({ optionsKey: "", pendingRouteIds: { outbound: "train" } });
  page.unmount();

  render(<BundleBuilder uuid="legacy" step="trip" header={null} footer={null} />);
  await act(async () => { await vi.dynamicImportSettled(); });
  expect(fetchBundle).toHaveBeenCalledOnce();
  act(() => vi.advanceTimersByTime(700));
  expect(updateBundle).not.toHaveBeenCalled();
  await act(async () => routes.resolve([{ ...train, id: "faster", durationMin: 90 }, train]));
  await act(async () => { await vi.dynamicImportSettled(); });
  act(() => vi.advanceTimersByTime(600));
  expect(updateBundle).toHaveBeenCalledExactlyOnceWith("legacy", expect.objectContaining({
    departure: data.departure, booked: data.booked, preference: "fast", outboundOption: train, hotelOptIn: false,
  }));
});

it.each(["empty", "error"])("does not erase an incomplete return after an %s result", async (failure) => {
  vi.useFakeTimers();
  const data = {
    ...emptySnapshot(),
    departure: { id: "dep", name: "Lyon", type: "departure" as const, coords: { lat: 45, lng: 4 } },
    venue: { id: "hall", name: "Paris", type: "venue" as const, coords: { lat: 48, lng: 2 } },
    checkin: "2099-05-01", checkout: "2099-05-01", preference: null, booked: { return: true },
    returnOption: { id: "train", mode: "train", price: 42 } as RouteOption,
  };
  vi.mocked(fetchBundle).mockResolvedValue({ uuid: failure, data, created_at: "", updated_at: "" });
  vi.mocked(updateBundle).mockResolvedValue(undefined);
  if (failure === "empty") vi.mocked(computeOptions).mockResolvedValue([]);
  else vi.mocked(computeOptions).mockRejectedValue(new Error("offline"));
  render(<BundleBuilder uuid={failure} step="home" header={null} footer={null} />);
  await act(async () => { await vi.dynamicImportSettled(); });
  expect(computeOptions).toHaveBeenCalledTimes(2);
  act(() => vi.advanceTimersByTime(700));
  fireEvent.click(screen.getByRole("button"));
  expect(updateBundle).not.toHaveBeenCalled();
  expect(readTripCache(failure)).toMatchObject({ optionsKey: "", pendingRouteIds: { return: "train" } });
});
