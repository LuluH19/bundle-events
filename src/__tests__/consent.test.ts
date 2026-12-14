import { describe, expect, it } from "vitest";
import { CONSENT_MAX_AGE_SECONDS, parseConsent, readCookie, serializeConsent } from "@/src/utils/consent";

const NOW = Date.UTC(2026, 10, 28, 12);

describe("consent cookie", () => {
  it("round-trips a choice", () => {
    expect(parseConsent(serializeConsent("granted", NOW), NOW)).toEqual({ analytics: "granted", at: NOW });
    expect(parseConsent(serializeConsent("denied", NOW), NOW)?.analytics).toBe("denied");
  });

  it("asks again once the choice is older than six months", () => {
    const value = serializeConsent("granted", NOW);
    expect(parseConsent(value, NOW + (CONSENT_MAX_AGE_SECONDS - 60) * 1000)).not.toBeNull();
    expect(parseConsent(value, NOW + (CONSENT_MAX_AGE_SECONDS + 60) * 1000)).toBeNull();
  });

  it("ignores garbage, other versions and future dates", () => {
    for (const raw of [undefined, "", "yes", `v1.granted.${NOW / 1000}`, "v1.maybe.1", serializeConsent("granted", NOW + 86_400_000)]) {
      expect(parseConsent(raw, NOW)).toBeNull();
    }
  });

  it("reads one cookie from a header", () => {
    expect(readCookie("a=1; be-consent=v2.denied.5; b=2", "be-consent")).toBe("v2.denied.5");
    expect(readCookie("a=1", "be-consent")).toBeUndefined();
  });
});
