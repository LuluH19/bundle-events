import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { firstNonEmpty, firstNonEmptyParallel, firstSuccess, sanitizeErrorMessage, withBudget } from "@/src/utils/fallback";

let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  warnSpy.mockRestore();
});

describe("firstNonEmpty", () => {
  it("garde le premier fournisseur qui renvoie des résultats", async () => {
    const result = await firstNonEmpty([
      { name: "a", run: async () => [] },
      { name: "b", run: async () => [1, 2] },
      { name: "c", run: async () => [3] },
    ]);
    expect(result).toEqual({ source: "b", value: [1, 2] });
  });

  it("passe au suivant quand un fournisseur échoue", async () => {
    const result = await firstNonEmpty([
      { name: "a", run: async () => Promise.reject(new Error("quota")) },
      { name: "b", run: async () => ["ok"] },
    ]);
    expect(result.source).toBe("b");
    expect(warnSpy).toHaveBeenCalledWith('[fallback] provider "a" failed: quota');
  });

  it("n'interrompt pas la chaîne si le gestionnaire d'erreur échoue ou rejette", async () => {
    const syncThrow = await firstNonEmpty(
      [
        { name: "a", run: async () => Promise.reject(new Error("down")) },
        { name: "b", run: async () => ["ok"] },
      ],
      () => {
        throw new Error("logger broken");
      }
    );
    expect(syncThrow).toEqual({ source: "b", value: ["ok"] });

    const asyncReject = await firstNonEmpty(
      [
        { name: "a", run: async () => Promise.reject(new Error("down")) },
        { name: "b", run: async () => ["ok"] },
      ],
      async () => {
        throw new Error("async logger broken");
      }
    );
    expect(asyncReject).toEqual({ source: "b", value: ["ok"] });
  });

  it("ne duplique pas les logs pour UpstreamUnavailableError déjà journalisé par api-cache", async () => {
    const cacheErr = new Error("ticketmaster unavailable (circuit_open)");
    cacheErr.name = "UpstreamUnavailableError";
    const result = await firstNonEmpty([
      { name: "ticketmaster", run: async () => Promise.reject(cacheErr) },
      { name: "openagenda", run: async () => ["ok"] },
    ]);
    expect(result.source).toBe("openagenda");
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("n'émet pas de console.warn dans le navigateur", async () => {
    vi.stubGlobal("window", {});
    try {
      const result = await firstNonEmpty([
        { name: "mapbox", run: async () => Promise.reject(new Error("no result")) },
        { name: "osrm", run: async () => ["ok"] },
      ]);
      expect(result.source).toBe("osrm");
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("renvoie une liste vide quand tout est vide ou en erreur", async () => {
    const result = await firstNonEmpty<number>([
      { name: "a", run: async () => [] },
      { name: "b", run: async () => Promise.reject(new Error("down")) },
    ]);
    expect(result).toEqual({ source: null, value: [] });
  });
});

describe("firstSuccess", () => {
  it("renvoie le premier succès et journalise l'échec du précédent", async () => {
    const result = await firstSuccess([
      { name: "mapbox", run: async () => Promise.reject(new Error("401")) },
      { name: "osrm", run: async () => "route" },
    ]);
    expect(result).toEqual({ source: "osrm", value: "route" });
    expect(warnSpy).toHaveBeenCalledWith('[fallback] provider "mapbox" failed: 401');
  });

  it("relance la dernière erreur quand tout échoue", async () => {
    await expect(
      firstSuccess([
        { name: "a", run: async () => Promise.reject(new Error("a")) },
        { name: "b", run: async () => Promise.reject(new Error("b")) },
      ])
    ).rejects.toThrow("b");
  });
});

describe("firstNonEmptyParallel", () => {
  it("lance toutes les sources en même temps et garde la première non vide dans l'ordre", async () => {
    const started: string[] = [];
    const step = (name: string, ms: number, value: number[]) => ({
      name,
      run: () => {
        started.push(name);
        return new Promise<number[]>((r) => setTimeout(() => r(value), ms));
      },
    });
    const t0 = Date.now();
    const res = await firstNonEmptyParallel([step("a", 30, []), step("b", 30, [2]), step("c", 5, [3])]);
    expect(res).toEqual({ source: "b", value: [2] });
    expect(started).toEqual(["a", "b", "c"]);
    expect(Date.now() - t0).toBeLessThan(55);
  });

  it("ignore une source en erreur et la journalise", async () => {
    const res = await firstNonEmptyParallel([
      { name: "ko", run: () => Promise.reject(new Error("401")) },
      { name: "ok", run: async () => [1] },
    ]);
    expect(res.source).toBe("ok");
    expect(warnSpy).toHaveBeenCalledWith('[fallback] provider "ko" failed: 401');
  });
});

describe("sanitizeErrorMessage", () => {
  it("masque les clés d'API, tokens, champs JSON et en-têtes d'autorisation sans faux positifs", () => {
    expect(
      sanitizeErrorMessage(
        new Error("GET https://app.ticketmaster.com/discovery/v2/events.json?apikey=tm-secret-123&keyword=Orelsan failed")
      )
    ).toBe("GET https://app.ticketmaster.com/discovery/v2/events.json?apikey=[REDACTED]&keyword=Orelsan failed");

    expect(
      sanitizeErrorMessage(new Error("https://api.mapbox.com/search?access_token=pk.eyJ123&q=bercy"))
    ).toBe("https://api.mapbox.com/search?access_token=[REDACTED]&q=bercy");

    expect(sanitizeErrorMessage(new Error("access_token=bare-secret"))).toBe("access_token=[REDACTED]");
    expect(sanitizeErrorMessage(new Error('apikey="example-secret"'))).toBe('apikey="[REDACTED]"');
    expect(sanitizeErrorMessage(new Error("access_token='example-secret'"))).toBe("access_token='[REDACTED]'");
    expect(sanitizeErrorMessage(new Error("secret_key=sk_live_1"))).toBe("secret_key=[REDACTED]");
    expect(sanitizeErrorMessage(new Error("?client_secret=cs123&apiToken=at456"))).toBe(
      "?client_secret=[REDACTED]&apiToken=[REDACTED]"
    );
    expect(sanitizeErrorMessage(new Error('{"X-API-Key":"json-secret","status":401}'))).toBe(
      '{"X-API-Key":"[REDACTED]","status":401}'
    );
    expect(sanitizeErrorMessage(new Error("{'apikey': 'single-quoted-secret'}"))).toBe("{'apikey': '[REDACTED]'}");
    expect(sanitizeErrorMessage(new Error('{"Authorization":"Bearer abc-secret"}'))).toBe(
      '{"Authorization":"Bearer [REDACTED]"}'
    );
    expect(sanitizeErrorMessage(new Error('{"Authorization":"Basic dXNlcjpwYXNz"}'))).toBe(
      '{"Authorization":"Basic [REDACTED]"}'
    );
    expect(sanitizeErrorMessage(new Error('Authorization: "Bearer quoted-token"'))).toBe(
      'Authorization: "Bearer [REDACTED]"'
    );
    expect(sanitizeErrorMessage(new Error("Authorization: Token tok-secret"))).toBe("Authorization: Token [REDACTED]");
    expect(sanitizeErrorMessage(new Error("X-Api-Key: hdr-secret"))).toBe("X-Api-Key: [REDACTED]");
    expect(sanitizeErrorMessage(new Error("Authorization: Bearer eyJhbGciOi123"))).toBe("Authorization: Bearer [REDACTED]");
    expect(sanitizeErrorMessage(new Error("Authorization: Basic dXNlcjpwYXNz"))).toBe("Authorization: Basic [REDACTED]");
    expect(sanitizeErrorMessage(new Error("Basic plan quota exceeded"))).toBe("Basic plan quota exceeded");
  });

  it("inclut la cause, préserve les parenthèses et gère les timeouts, causes fetch et boucles", () => {
    const root = new Error("GET https://app.ticketmaster.com/events?apikey=secret999");
    const wrapped = new TypeError("fetch failed", { cause: root });
    expect(sanitizeErrorMessage(wrapped)).toBe("TypeError: fetch failed (GET https://app.ticketmaster.com/events?apikey=[REDACTED])");

    const timeout = new DOMException("The operation was aborted due to timeout", "TimeoutError");
    expect(sanitizeErrorMessage(timeout)).toBe("TimeoutError: The operation was aborted due to timeout");

    const circular = new Error("loop") as Error & { cause?: unknown };
    circular.cause = circular;
    expect(sanitizeErrorMessage(circular)).toBe("loop");
  });
});

describe("withBudget", () => {
  it("rend la valeur de repli si la source dépasse le budget", async () => {
    const slow = new Promise<string>((r) => setTimeout(() => r("tard"), 50));
    await expect(withBudget(slow, 10, "repli")).resolves.toBe("repli");
  });

  it("rend la vraie valeur si elle arrive à temps, et le repli en cas d'erreur", async () => {
    await expect(withBudget(Promise.resolve("ok"), 50, "repli")).resolves.toBe("ok");
    await expect(withBudget(Promise.reject(new Error("x")), 50, "repli")).resolves.toBe("repli");
  });
});
