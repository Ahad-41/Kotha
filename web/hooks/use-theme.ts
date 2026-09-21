"use client";

import { useSyncExternalStore } from "react";
import { getStoredTheme, setStoredTheme, type ThemePreference } from "@/lib/theme";

const listeners = new Set<() => void>();

function subscribe(callback: () => void): () => void {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

function notify(): void {
  listeners.forEach((listener) => listener());
}

function getServerSnapshot(): ThemePreference {
  return "system";
}

/** Reads/writes the theme preference via useSyncExternalStore so the value
 * is hydration-safe (server always sees "system") without needing an effect. */
export function useTheme(): { theme: ThemePreference; setTheme: (theme: ThemePreference) => void } {
  const theme = useSyncExternalStore(subscribe, getStoredTheme, getServerSnapshot);

  function setTheme(next: ThemePreference) {
    setStoredTheme(next);
    notify();
  }

  return { theme, setTheme };
}
