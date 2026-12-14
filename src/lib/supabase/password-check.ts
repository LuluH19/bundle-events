import "server-only";

import { createClient } from "@supabase/supabase-js";
import { supabaseConfig } from "@/src/config/supabase";

export async function passwordMatches(email: string, password: string): Promise<boolean> {
  const client = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.session) return false;
  await client.auth.signOut({ scope: "local" });
  return true;
}
