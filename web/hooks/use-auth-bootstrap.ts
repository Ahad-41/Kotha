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
        // If we already have a session in store/localStorage, don't wipe it out
        // on a transient network glitch or backend recompilation.
        const currentToken = useAuthStore.getState().accessToken;
        if (!currentToken) {
          useAuthStore.getState().clearAuth();
        }
      } finally {
        useAuthStore.getState().setHydrated();
        bootstrapPromise = null;
      }
    })();
  }
  return bootstrapPromise;
}

/** On first mount, tries to restore a session from the httpOnly refresh cookie or localStorage. */
export function useAuthBootstrap() {
  const accessToken = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const isHydrated = useAuthStore((state) => state.isHydrated);

  useEffect(() => {
    // If the store already has an active session (e.g. rehydrated from localStorage),
    // mark as hydrated and skip redundant network calls.
    if (accessToken && user) {
      if (!isHydrated) {
        useAuthStore.getState().setHydrated();
      }
      return;
    }
    if (isHydrated) return;
    void startBootstrap();
  }, [isHydrated, accessToken, user]);

  return { accessToken, user, isLoading: !isHydrated };
}
