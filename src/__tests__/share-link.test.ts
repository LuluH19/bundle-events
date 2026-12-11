import { describe, expect, it } from "vitest";
import { shareBaseUrl, tripShareLink } from "@/src/utils/share-link";

const UUID = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";

describe("shareBaseUrl", () => {
  it("prend l'adresse publique du site quand elle est configurée", () => {
    expect(shareBaseUrl("https://bundleevent.me/", "https://bundle-events-git-feat.vercel.app")).toBe("https://bundleevent.me");
  });

  it("garde l'origine de la page quand le site n'est configuré qu'en local", () => {
    expect(shareBaseUrl("http://localhost:3000", "http://192.168.1.20:3000")).toBe("http://192.168.1.20:3000");
    expect(shareBaseUrl(undefined, "https://bundleevent.me")).toBe("https://bundleevent.me");
    expect(shareBaseUrl("  ", "https://bundleevent.me/")).toBe("https://bundleevent.me");
  });
});

describe("tripShareLink", () => {
  it("pointe vers l'écran Réserver du voyage", () => {
    expect(tripShareLink(UUID, "https://bundleevent.me")).toBe(`https://bundleevent.me/${UUID}/reserver`);
  });

  it("ne construit rien sans adresse de base", () => {
    expect(tripShareLink(UUID, "")).toBe("");
  });
});
