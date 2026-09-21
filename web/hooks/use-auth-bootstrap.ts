"use client";

import { useEffect } from "react";
import { api } from "@/lib/api";
import { getStoredRefreshToken, useAuthStore } from "@/stores/auth-store";

/** On first mount, tries to restore a session from the stored refresh token. */
export function useAuthBootstrap() {
  const accessToken = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const isHydrated = useAuthStore((state) => state.isHydrated);

  useEffect(() => {
    if (isHydrated) return undefined;

    let cancelled = false;

    async function bootstrap() {
      const refreshToken = getStoredRefreshToken();
      if (!refreshToken) return;

      try {
        const refreshed = await api.refresh(refreshToken);
        const me = await api.me(refreshed.accessToken);
        if (!cancelled) {
          useAuthStore.getState().setAuth(refreshed.accessToken, me, refreshed.refreshToken);
        }
      } catch {
        if (!cancelled) {
          useAuthStore.getState().clearAuth();
        }
      }
    }

    bootstrap().finally(() => {
      if (!cancelled) {
        useAuthStore.getState().setHydrated();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isHydrated]);

  return { accessToken, user, isLoading: !isHydrated };
}
