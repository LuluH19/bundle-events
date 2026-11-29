import "server-only";

import { cookies } from "next/headers";
import { createServerClient, type CookieOptionsWithName } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authConfig } from "@/src/config";
import { supabaseConfig } from "@/src/config/supabase";
import type { HomeAddress } from "@/src/types";
import { parseHomeAddress } from "@/src/utils/home-address";

export interface CurrentUser {
  id: string;
  email: string | null;
  home: HomeAddress | null;
}

export const sessionCookieOptions: CookieOptionsWithName = {
  name: authConfig.sessionCookie,
  path: "/",
  sameSite: "lax",
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  maxAge: authConfig.sessionMaxAgeSeconds,
};

export function authAvailable(): boolean {
  return Boolean(supabaseConfig.url && supabaseConfig.anonKey);
}

export function hasSessionCookie(names: string[]): boolean {
  return names.some((n) => n === authConfig.sessionCookie || n.startsWith(`${authConfig.sessionCookie}.`));
}

export async function getSupabaseSession(): Promise<SupabaseClient | null> {
  if (!authAvailable()) return null;
  const cookieStore = await cookies();
  return createServerClient(supabaseConfig.url, supabaseConfig.anonKey, {
    cookieOptions: sessionCookieOptions,
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {}
      },
    },
  });
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  if (!authAvailable()) return null;
  const cookieStore = await cookies();
  if (!hasSessionCookie(cookieStore.getAll().map((c) => c.name))) return null;
  const supabase = await getSupabaseSession();
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return { id: data.user.id, email: data.user.email?.toLowerCase() ?? null, home: parseHomeAddress(data.user.user_metadata?.home) };
}
