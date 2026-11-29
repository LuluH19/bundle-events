import { authAvailable, getCurrentUser } from "@/src/lib/supabase/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = authAvailable() ? await getCurrentUser() : null;
  return Response.json(
    { available: authAvailable(), user: user ? { email: user.email, home: user.home } : null },
    { headers: { "Cache-Control": "no-store" } },
  );
}
