import { googleAuthAvailable } from "@/src/lib/google-oauth";
import { authAvailable, getCurrentUser } from "@/src/lib/supabase/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = authAvailable() ? await getCurrentUser() : null;
  return Response.json(
    {
      available: authAvailable(),
      google: googleAuthAvailable(),
      user: user ? { id: user.id, email: user.email, pseudo: user.pseudo, home: user.home, hasPassword: user.hasPassword, isAdmin: user.isAdmin } : null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
