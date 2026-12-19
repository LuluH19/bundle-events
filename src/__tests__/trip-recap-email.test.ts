import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));
vi.mock("@/src/lib/posthog-logs", () => ({ logBundleLinkEmailRequested: vi.fn(), flushPostHogLogs: vi.fn() }));

const row: { data: unknown } = { data: null };
vi.mock("@/src/lib/supabase/server", () => ({
  getSupabaseAdmin: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row.data ? { uuid: UUID, data: row.data } : null, error: null }) }) }),
      update: () => ({ eq: () => ({ is: () => ({ is: async () => ({ error: null }) }) }) }),
    }),
  }),
}));

import { POST as saveEmail } from "@/src/app/api/bundles/[uuid]/save/route";
import { GET as previewEmail } from "@/src/app/api/dev/recap-email/route";
import { resetRateLimits } from "@/src/lib/rate-limit";
import { RECAP_EMAIL_SAMPLE } from "@/src/utils/constants/recap-email-sample";
import { buildTripRecap, recapEmailHtml, recapEmailSubject, recapEmailText } from "@/src/utils/trip-recap-email";
import { formatDuration } from "@/src/utils/format";
import type { BundleSnapshot } from "@/src/types";

const UUID = "11111111-2222-4333-8444-555555555555";
const SITE = "https://bundleevent.me";

describe("buildTripRecap", () => {
  const recap = buildTripRecap(RECAP_EMAIL_SAMPLE, `${SITE}/`, UUID);

  it("carries the event, dates and the link back to the trip", () => {
    expect(recap.eventName).toBe("Concert à la LDLC Arena");
    expect(recap.dateLabel).toMatch(/12 déc\..*→.*13 déc\./);
    expect(recap.tripLink).toBe(`${SITE}/${UUID}/reserver`);
  });

  it("gives each leg a duration that matches its departure and arrival times", () => {
    for (const leg of recap.legs) {
      const [dh, dm] = leg.departure.split(":").map(Number);
      const [ah, am] = leg.arrival.split(":").map(Number);
      const minutes = ah * 60 + am - (dh * 60 + dm);
      expect(leg.duration).toBe(formatDuration(minutes));
    }
  });

  it("lists both legs with times, price and absolute booking links", () => {
    expect(recap.legs.map((l) => l.title)).toEqual(["Aller", "Retour"]);
    const [out, back] = recap.legs;
    expect(out.from).toBe("12 rue de la Roquette");
    expect(out.to).toBe("Concert à la LDLC Arena");
    expect(out.departure < out.arrival).toBe(true);
    expect(out.arrival).toMatch(/^1[89]:\d{2}$/);
    expect(back.departure).toBe("10:00");
    expect(out.price).toBe("49 €");
    expect(out.links.find((l) => l.provider === "Trainline")?.href).toMatch(new RegExp(`^${SITE}/api/booking/train\\?`));
  });

  it("prices the hotel for the nights and sums the total", () => {
    expect(recap.hotel?.stay).toMatch(/^1 nuit/);
    expect(recap.hotel?.price).toBe("78 € (78 € la nuit)");
    expect(recap.hotel?.link.href).toContain("booking.com");
    expect(recap.total).toBe("176 €");
    expect(recap.estimated).toBe(false);
  });

  it("handles a one-way trip without hotel price", () => {
    const oneWay: BundleSnapshot = {
      ...RECAP_EMAIL_SAMPLE,
      roundTrip: false,
      checkout: "",
      selectedHotel: { ...RECAP_EMAIL_SAMPLE.selectedHotel!, pricePerNight: undefined },
    };
    const r = buildTripRecap(oneWay, SITE, UUID);
    expect(r.legs).toHaveLength(1);
    expect(r.dateLabel).toMatch(/aller simple$/);
    expect(r.hotel?.price).toBe("Prix à voir sur Booking.com");
    expect(r.estimated).toBe(true);
  });

  it("drops the hotel on a day trip without opt-in", () => {
    const dayTrip: BundleSnapshot = { ...RECAP_EMAIL_SAMPLE, checkout: RECAP_EMAIL_SAMPLE.checkin, hotelOptIn: false };
    const r = buildTripRecap(dayTrip, SITE, UUID);
    expect(r.hotel).toBeNull();
    expect(r.dateLabel).toMatch(/aller-retour dans la journée$/);
  });
});

describe("recap email", () => {
  const recap = buildTripRecap(RECAP_EMAIL_SAMPLE, SITE, UUID);

  it("loads the logo from the public site, even when sent from a local server", () => {
    const html = recapEmailHtml(buildTripRecap(RECAP_EMAIL_SAMPLE, "http://localhost:3000", UUID));
    expect(html).toContain('src="https://bundleevent.me/favicon/web-app-manifest-192x192.png"');
    expect(html).not.toContain("localhost:3000/favicon");
  });

  it("shows the whole trip in HTML and text, branded and without the backend name", () => {
    const html = recapEmailHtml(recap);
    const text = recapEmailText(recap);
    for (const body of [html, text]) {
      expect(body).toContain("Bundle Events");
      expect(body).toContain(recap.tripLink);
      expect(body).toContain("Hôtel des Canuts");
      expect(body).toContain("176 €");
      expect(body).toContain("Trainline");
    }
    expect(html).toContain("#16153a");
    expect(html).toContain("#d23f24");
    expect(`${html}${text}${recapEmailSubject(recap)}`.toLowerCase()).not.toContain("supabase");
  });

  it("escapes names coming from shared bundles", () => {
    const evil: BundleSnapshot = {
      ...RECAP_EMAIL_SAMPLE,
      venue: { ...RECAP_EMAIL_SAMPLE.venue!, name: '<script>alert(1)</script>"' },
      selectedHotel: { ...RECAP_EMAIL_SAMPLE.selectedHotel!, name: "<img src=x onerror=alert(1)>" },
    };
    const html = recapEmailHtml(buildTripRecap(evil, SITE, UUID));
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;script&gt;");
  });
});

describe("POST /api/bundles/[uuid]/save", () => {
  const call = (email = "lea@example.com") =>
    saveEmail(
      new NextRequest(`${SITE}/api/bundles/${UUID}/save`, {
        method: "POST",
        body: JSON.stringify({ email }),
        headers: { "x-forwarded-for": "203.0.113.7", origin: SITE, host: new URL(SITE).host },
      }),
      { params: Promise.resolve({ uuid: UUID }) },
    );

  beforeEach(() => {
    resetRateLimits();
    row.data = RECAP_EMAIL_SAMPLE;
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("sends the recap through Brevo with an HTML and a text version", async () => {
    vi.stubEnv("BREVO_API_KEY", "test-key");
    const fetchMock = vi.fn(async () => new Response("{}", { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await call();
    expect(await res.json()).toMatchObject({ ok: true, sent: true, failed: false });
    const payload = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(payload.subject).toBe("Ton voyage pour Concert à la LDLC Arena");
    expect(payload.htmlContent).toContain("Hôtel des Canuts");
    expect(payload.textContent).toContain("Réserver sur Trainline");
  });

  it("reports a failed send so the traveller can retry, and logs it", async () => {
    vi.stubEnv("BREVO_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("bad sender", { status: 400 })));
    const res = await call();
    expect(await res.json()).toMatchObject({ ok: true, sent: false, failed: true });
    expect(console.error).toHaveBeenCalled();
  });

  it("does not report a failure when email sending is not configured", async () => {
    vi.stubEnv("BREVO_API_KEY", "");
    const res = await call();
    expect(await res.json()).toMatchObject({ sent: false, failed: false });
  });

  it("limits repeated sends from the same address", async () => {
    vi.stubEnv("BREVO_API_KEY", "");
    for (let i = 0; i < 5; i++) expect((await call()).status).toBe(200);
    expect((await call()).status).toBe(429);
  });
});

describe("GET /api/dev/recap-email", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("renders the sample outside production", async () => {
    const res = await previewEmail(new NextRequest(`${SITE}/api/dev/recap-email`));
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Hôtel des Canuts");
  });

  it("does not exist in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const res = await previewEmail(new NextRequest(`${SITE}/api/dev/recap-email`));
    expect(res.status).toBe(404);
  });
});
