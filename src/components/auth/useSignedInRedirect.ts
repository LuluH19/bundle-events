"use client";

import { useRouter } from "next/navigation";
import { refreshSession } from "@/src/hooks/useCurrentUser";

export function useSignedInRedirect() {
  const router = useRouter();
  return async () => {
    await refreshSession();
    router.push("/#mes-voyages");
  };
}
