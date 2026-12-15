"use client";

import { useRouter } from "next/navigation";
import { authConfig } from "@/src/config/auth";
import { refreshSession } from "@/src/hooks/useCurrentUser";

export function useSignedInRedirect(path: string = authConfig.signedInPath) {
  const router = useRouter();
  return async () => {
    await refreshSession();
    router.push(path);
  };
}
