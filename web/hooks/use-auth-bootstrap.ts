"use client";

import { useEffect } from "react";
import { api } from "@/lib/api";
import { useAuthStore } from "@/stores/auth-store";

// Module-level (not per-component) so React StrictMode's dev-mode double
// effect-invoke — or multiple components mounting this hook at once — can
// never fire two concurrent /api/auth/refresh calls. That race was real:
// the refresh token rotates on use, so the second call would 401 on the
// already-rotated token and clear the httpOnly cookie, silently logging the
// user out on their very next page load. Coalescing into one shared promise
// makes every caller await the same single network round trip instead.
let bootstrapPromise: Promise<void> | null = null;

function startBootstrap(): Promise<void> {
  if (!bootstrapPromise) {
    bootstrapPromise = (async () => {
      try {
        const refreshed = await api.refresh();
        const me = await api.me(refreshed.accessToken);
        useAuthStore.getState().setAuth(refreshed.accessToken, me);
      } catch {
        useAuthStore.getState().clearAuth();
      } finally {
        useAuthStore.getState().setHydrated();
      }
    })();
  }
  return bootstrapPromise;
}

/** On first mount, tries to restore a session from the httpOnly refresh cookie. */
export function useAuthBootstrap() {
  const accessToken = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const isHydrated = useAuthStore((state) => state.isHydrated);

  useEffect(() => {
    if (isHydrated) return;
    void startBootstrap();
  }, [isHydrated]);

  return { accessToken, user, isLoading: !isHydrated };
}
