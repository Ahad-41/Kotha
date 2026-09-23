"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  applyTheme,
  getStoredTheme,
  resolveIsDark,
  setStoredTheme,
  THEME_KEY,
  type ThemePreference,
} from "@/lib/theme";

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

// Global media & storage listeners initialized once on browser load
if (typeof window !== "undefined") {
  const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

  const handleSystemThemeChange = () => {
    const current = getStoredTheme();
    if (current === "system") {
      applyTheme("system");
      notify();
    }
  };

  if (typeof mediaQuery.addEventListener === "function") {
    mediaQuery.addEventListener("change", handleSystemThemeChange);
  } else if (typeof (mediaQuery as MediaQueryList).addListener === "function") {
    (mediaQuery as MediaQueryList).addListener(handleSystemThemeChange);
  }

  window.addEventListener("storage", (event) => {
    if (event.key === THEME_KEY) {
      applyTheme(getStoredTheme());
      notify();
    }
  });
}

export interface UseThemeReturn {
  theme: ThemePreference;
  resolvedTheme: "light" | "dark";
  isDark: boolean;
  setTheme: (theme: ThemePreference) => void;
  toggleTheme: () => void;
}

/** Reads/writes theme preference and synchronizes contextually with OS system preference */
export function useTheme(): UseThemeReturn {
  const theme = useSyncExternalStore(subscribe, getStoredTheme, getServerSnapshot);

  useEffect(() => {
    // Ensure the document classes match the active theme upon hydration
    applyTheme(theme);
  }, [theme]);

  const isDark = resolveIsDark(theme);
  const resolvedTheme: "light" | "dark" = isDark ? "dark" : "light";

  function setTheme(next: ThemePreference) {
    setStoredTheme(next);
    notify();
  }

  function toggleTheme() {
    if (theme === "system") {
      setTheme(isDark ? "light" : "dark");
    } else if (theme === "dark") {
      setTheme("light");
    } else {
      setTheme("dark");
    }
  }

  return {
    theme,
    resolvedTheme,
    isDark,
    setTheme,
    toggleTheme,
  };
}
