import "server-only";

import { cookies } from "next/headers";
import { createServerClient, type CookieOptions, type CookieOptionsWithName } from "@supabase/ssr";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { adminConfig, authConfig } from "@/src/config";
import { supabaseConfig } from "@/src/config/supabase";
import type { HomeAddress } from "@/src/types";
import { parseHomeAddress } from "@/src/utils/home-address";
import { normalizePseudo } from "@/src/utils/auth";

export interface CurrentUser {
  id: string;
  email: string | null;
  pseudo: string | null;
  home: HomeAddress | null;
  hasPassword: boolean;
  isAdmin: boolean;
}

export const baseCookieOptions: CookieOptions = {
  path: "/",
  sameSite: "lax",
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
};

export const sessionCookieOptions: CookieOptionsWithName = { ...baseCookieOptions, name: authConfig.sessionCookie };

export function sessionCookieWrite(options: CookieOptions | undefined, remember: boolean): CookieOptions {
  const next: CookieOptions & { name?: string } = { ...baseCookieOptions, ...options };
  delete next.name;
  if (next.maxAge === 0) return next;
  delete next.expires;
  if (remember) next.maxAge = authConfig.sessionMaxAgeSeconds;
  else delete next.maxAge;
  return next;
}

export function rememberFromCookie(value: string | undefined): boolean {
  return value !== "0";
}

export function authAvailable(): boolean {
  return Boolean(supabaseConfig.url && supabaseConfig.anonKey);
}

export function hasSessionCookie(names: string[]): boolean {
  return names.some((n) => n === authConfig.sessionCookie || n.startsWith(`${authConfig.sessionCookie}.`));
}

export async function getSupabaseSession(remember?: boolean): Promise<SupabaseClient | null> {
  if (!authAvailable()) return null;
  const cookieStore = await cookies();
  const keep = remember ?? rememberFromCookie(cookieStore.get(authConfig.rememberCookie)?.value);
  if (remember !== undefined) {
    try {
      cookieStore.set(authConfig.rememberCookie, remember ? "1" : "0", sessionCookieWrite({}, remember));
    } catch {}
  }
  return createServerClient(supabaseConfig.url, supabaseConfig.anonKey, {
    cookieOptions: sessionCookieOptions,
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, sessionCookieWrite(options, keep)));
        } catch {}
      },
    },
  });
}

export async function clearRememberCookie() {
  const cookieStore = await cookies();
  try {
    cookieStore.set(authConfig.rememberCookie, "", { ...baseCookieOptions, maxAge: 0 });
  } catch {}
}

/** Admin rights live in `app_metadata.role`, which only the service-role key can write (never the user). */
export function isAdminUser(user: Pick<User, "app_metadata">): boolean {
  return user.app_metadata?.role === adminConfig.role;
}

export function toCurrentUser(user: User): CurrentUser {
  return {
    id: user.id,
    email: user.email?.toLowerCase() ?? null,
    pseudo: normalizePseudo(user.user_metadata?.pseudo),
    home: parseHomeAddress(user.user_metadata?.home),
    hasPassword: user.app_metadata?.password_set === true,
    isAdmin: isAdminUser(user),
  };
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  if (!authAvailable()) return null;
  const cookieStore = await cookies();
  if (!hasSessionCookie(cookieStore.getAll().map((c) => c.name))) return null;
  const supabase = await getSupabaseSession();
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return toCurrentUser(data.user);
}

/** The signed-in user when they are an admin, otherwise null. Checked against the auth server on every call. */
export async function getCurrentAdmin(): Promise<CurrentUser | null> {
  const user = await getCurrentUser();
  return user?.isAdmin ? user : null;
}
