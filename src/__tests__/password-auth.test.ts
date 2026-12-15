import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

const TOKEN = "b".repeat(56);
const STRONG = "Concerts-Lyon-2027!";

const state = {
  existing: false,
  verifyError: false,
  signInError: false,
  recoveryUserExists: true,
  sessionUser: { id: "u1", email: "lea@exemple.fr", user_metadata: {} as Record<string, unknown>, app_metadata: {} as Record<string, unknown> },
};
const generateLink = vi.fn();
const updateUserById = vi.fn();
const verifyOtp = vi.fn();
const signInWithPassword = vi.fn();
const signOut = vi.fn();
const sendAuthEmail = vi.fn();
const passwordMatches = vi.fn();
const currentUser = { id: "u1", email: "lea@exemple.fr", pseudo: "Léa", hasPassword: true };
const cookieSets: { name: string; value: string; options: Record<string, unknown> }[] = [];

vi.mock("@/src/lib/email", () => ({ sendAuthEmail: (...args: unknown[]) => sendAuthEmail(...args) }));
vi.mock("@/src/lib/rate-limit", async (orig) => {
  const real = await orig<typeof import("@/src/lib/rate-limit")>();
  return { ...real, underDailyLimit: async () => true };
});
vi.mock("@/src/lib/supabase/server", () => ({
  getSupabaseAdmin: () => ({ auth: { admin: { generateLink, updateUserById } } }),
}));
vi.mock("@/src/lib/supabase/password-check", () => ({ passwordMatches: (...args: unknown[]) => passwordMatches(...args) }));
vi.mock("@/src/lib/supabase/session", () => ({
  authAvailable: () => true,
  getCurrentUser: async () => currentUser,
  getSupabaseSession: async (remember?: boolean) => {
    cookieSets.push({ name: "be-remember", value: remember === false ? "0" : "1", options: {} });
    return { auth: { verifyOtp, signInWithPassword, signOut } };
  },
}));

import { resetRateLimits } from "@/src/lib/rate-limit";
import { checkPassword, isSamePassword, isStrongPassword, passwordScore } from "@/src/utils/password";
const { afterTasks } = vi.hoisted(() => ({ afterTasks: [] as (() => Promise<void>)[] }));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (task: () => Promise<void>) => afterTasks.push(task),
}));
async function runAfterTasks() {
  for (const task of afterTasks.splice(0)) await task();
}

import { POST as signup } from "@/src/app/api/auth/signup/route";
import { POST as complete } from "@/src/app/api/auth/signup/complete/route";
import { POST as login } from "@/src/app/api/auth/login/route";
import { POST as forgot } from "@/src/app/api/auth/password/forgot/route";
import { POST as reset } from "@/src/app/api/auth/password/reset/route";
import { POST as changePassword } from "@/src/app/api/me/password/route";

let ip = 0;
function req(path: string, body: unknown, origin = "http://localhost:3000") {
  ip += 1;
  return new NextRequest(`http://localhost:3000${path}`, {
    method: "POST",
    headers: { origin, host: "localhost:3000", "content-type": "application/json", "x-forwarded-for": `10.0.0.${ip}` },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  resetRateLimits();
  cookieSets.length = 0;
  state.existing = false;
  state.verifyError = false;
  state.signInError = false;
  state.recoveryUserExists = true;
  for (const m of [generateLink, updateUserById, verifyOtp, signInWithPassword, signOut, sendAuthEmail, passwordMatches]) m.mockReset();
  passwordMatches.mockResolvedValue(false);
  generateLink.mockImplementation(async ({ type }: { type: string }) => {
    if (type === "recovery" && !state.recoveryUserExists) return { data: null, error: { message: "User not found" } };
    return {
      data: { properties: { hashed_token: TOKEN }, user: { app_metadata: state.existing ? { password_set: true } : {} } },
      error: null,
    };
  });
  updateUserById.mockResolvedValue({ error: null });
  verifyOtp.mockImplementation(async () => (state.verifyError ? { data: {}, error: { message: "expired" } } : { data: { user: state.sessionUser }, error: null }));
  signInWithPassword.mockImplementation(async () => (state.signInError ? { data: {}, error: { message: "Invalid login" } } : { data: { user: state.sessionUser }, error: null }));
  sendAuthEmail.mockResolvedValue(true);
});

describe("password rules", () => {
  it("accepts a long, varied password", () => {
    expect(isStrongPassword(STRONG)).toBe(true);
    expect(passwordScore(STRONG)).toBeGreaterThanOrEqual(3);
  });

  it("reports each missing rule", () => {
    const checks = checkPassword("abcdefghij");
    expect(checks).toMatchObject({ length: true, lower: true, upper: false, digit: false, symbol: false });
    expect(isStrongPassword("Court1!")).toBe(false);
  });

  it("refuses common passwords and personal data", () => {
    expect(isStrongPassword("Azerty123456!")).toBe(false);
    expect(isStrongPassword("Motdepasse2026!")).toBe(false);
    expect(isStrongPassword("Lea.martin-2027!", { email: "lea.martin@exemple.fr" })).toBe(false);
    expect(isStrongPassword("Roland_Huon-88!", { pseudo: "RolandHuon" })).toBe(false);
  });

  it("refuses passwords longer than the hashing limit", () => {
    expect(isStrongPassword(`Aa1!${"x".repeat(80)}`)).toBe(false);
  });
});

describe("POST /api/auth/signup", () => {
  it("sends the signup link to a new address", async () => {
    const res = await signup(req("/api/auth/signup", { email: "Lea@Exemple.fr" }));
    expect(res.status).toBe(200);
    expect(sendAuthEmail).toHaveBeenCalledWith("lea@exemple.fr", "signup", expect.stringContaining("/inscription/finaliser?jeton="));
  });

  it("answers the same way for an existing account, but sends a sign-in reminder", async () => {
    state.existing = true;
    const res = await signup(req("/api/auth/signup", { email: "lea@exemple.fr" }));
    expect(await res.json()).toEqual({ ok: true });
    expect(sendAuthEmail).toHaveBeenCalledWith("lea@exemple.fr", "exists", expect.stringContaining("/connexion"));
  });

  it("refuses other origins and bad addresses", async () => {
    expect((await signup(req("/api/auth/signup", { email: "a@b.fr" }, "https://evil.example"))).status).toBe(403);
    expect((await signup(req("/api/auth/signup", { email: "nope" }))).status).toBe(400);
  });
});

describe("POST /api/auth/signup/complete", () => {
  const body = { jeton: TOKEN, email: "lea@exemple.fr", pseudo: "Léa", password: STRONG, remember: true };

  it("confirms the address, stores password and pseudo, and keeps the session", async () => {
    const res = await complete(req("/api/auth/signup/complete", body));
    expect(res.status).toBe(200);
    expect(verifyOtp).toHaveBeenCalledWith({ type: "email", token_hash: TOKEN });
    expect(updateUserById).toHaveBeenCalledWith("u1", { password: STRONG, user_metadata: { pseudo: "Léa" }, app_metadata: { password_set: true } });
    expect(signInWithPassword).toHaveBeenCalledWith({ email: "lea@exemple.fr", password: STRONG });
    expect(updateUserById.mock.invocationCallOrder[0]).toBeLessThan(signInWithPassword.mock.invocationCallOrder[0]);
    expect(cookieSets.at(-1)?.value).toBe("1");
  });

  it("checks the password before spending the link", async () => {
    const res = await complete(req("/api/auth/signup/complete", { ...body, password: "faible" }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "weak_password" });
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("rejects an expired link or a bad pseudo", async () => {
    expect((await complete(req("/api/auth/signup/complete", { ...body, pseudo: "x" }))).status).toBe(400);
    state.verifyError = true;
    const res = await complete(req("/api/auth/signup/complete", body));
    expect(await res.json()).toEqual({ error: "link" });
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it("forgets the device when asked", async () => {
    await complete(req("/api/auth/signup/complete", { ...body, remember: false }));
    expect(cookieSets.at(-1)?.value).toBe("0");
  });
});

describe("POST /api/auth/login", () => {
  it("signs in with e-mail and password", async () => {
    const res = await login(req("/api/auth/login", { email: "LEA@exemple.fr", password: STRONG, remember: false }));
    expect(res.status).toBe(200);
    expect(signInWithPassword).toHaveBeenCalledWith({ email: "lea@exemple.fr", password: STRONG });
    expect(cookieSets.at(-1)?.value).toBe("0");
  });

  it("gives the same answer for a wrong password or an unknown address", async () => {
    state.signInError = true;
    const res = await login(req("/api/auth/login", { email: "lea@exemple.fr", password: "wrong" }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "invalid_credentials" });
    expect((await login(req("/api/auth/login", { email: "nope", password: "x" }))).status).toBe(401);
  });

  it("slows down repeated attempts on one address", async () => {
    state.signInError = true;
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) codes.push((await login(req("/api/auth/login", { email: "lea@exemple.fr", password: "x" }))).status);
    expect(codes.at(-1)).toBe(429);
  });
});

describe("password reset", () => {
  it("answers ok whether the account exists or not", async () => {
    expect(await (await forgot(req("/api/auth/password/forgot", { email: "lea@exemple.fr" }))).json()).toEqual({ ok: true });
    // The answer left before any email work: its duration does not reveal the account.
    expect(generateLink).not.toHaveBeenCalled();
    await runAfterTasks();
    expect(sendAuthEmail).toHaveBeenCalledWith("lea@exemple.fr", "reset", expect.stringContaining("/connexion/nouveau-mot-de-passe?jeton="));
    sendAuthEmail.mockClear();
    state.recoveryUserExists = false;
    expect(await (await forgot(req("/api/auth/password/forgot", { email: "ghost@exemple.fr" }))).json()).toEqual({ ok: true });
    await runAfterTasks();
    expect(sendAuthEmail).not.toHaveBeenCalled();
  });

  it("sets the new password from a recovery link", async () => {
    const res = await reset(req("/api/auth/password/reset", { jeton: TOKEN, password: STRONG }));
    expect(res.status).toBe(200);
    expect(verifyOtp).toHaveBeenCalledWith({ type: "recovery", token_hash: TOKEN });
    expect(updateUserById).toHaveBeenCalledWith("u1", { password: STRONG, app_metadata: { password_set: true } });
    expect(signInWithPassword).toHaveBeenCalledWith({ email: "lea@exemple.fr", password: STRONG });
  });

  it("rejects a weak password without spending the link", async () => {
    expect((await reset(req("/api/auth/password/reset", { jeton: TOKEN, password: "faible" }))).status).toBe(400);
    expect(verifyOtp).not.toHaveBeenCalled();
  });
});

describe("same password", () => {
  const OTHER = "Festivals-Nantes-2028?";

  it("compares the exact strings only", () => {
    expect(isSamePassword(STRONG, STRONG)).toBe(true);
    expect(isSamePassword(STRONG, STRONG.toLowerCase())).toBe(false);
    expect(isSamePassword("", "")).toBe(false);
    expect(isSamePassword(undefined, STRONG)).toBe(false);
  });

  it("refuses a reset to the current password and signs out", async () => {
    passwordMatches.mockResolvedValue(true);
    const res = await reset(req("/api/auth/password/reset", { jeton: TOKEN, password: STRONG }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "same_password_link" });
    expect(passwordMatches).toHaveBeenCalledWith("lea@exemple.fr", STRONG);
    expect(updateUserById).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalled();
  });

  it("maps a same_password error from Supabase on reset", async () => {
    updateUserById.mockResolvedValue({ error: { code: "same_password", message: "New password should be different from the old password." } });
    const res = await reset(req("/api/auth/password/reset", { jeton: TOKEN, password: STRONG }));
    expect(await res.json()).toEqual({ error: "same_password_link" });
  });

  it("refuses a change to the current password before any update", async () => {
    passwordMatches.mockResolvedValue(true);
    const res = await changePassword(req("/api/me/password", { current: STRONG, password: STRONG }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "same_password" });
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it("still checks the current password first", async () => {
    const res = await changePassword(req("/api/me/password", { current: STRONG, password: STRONG }));
    expect(await res.json()).toEqual({ error: "wrong_password" });
  });

  it("changes to a different password", async () => {
    passwordMatches.mockResolvedValue(true);
    const res = await changePassword(req("/api/me/password", { current: STRONG, password: OTHER }));
    expect(res.status).toBe(200);
    expect(updateUserById).toHaveBeenCalledWith("u1", { password: OTHER, app_metadata: { password_set: true } });
  });
});
