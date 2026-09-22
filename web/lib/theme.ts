export type ThemePreference = "light" | "dark" | "system";

export const THEME_KEY = "kotha_theme";

export function getStoredTheme(): ThemePreference {
  if (typeof window === "undefined") return "system";
  const stored = localStorage.getItem(THEME_KEY);
  return stored === "light" || stored === "dark" || stored === "system" ? stored : "system";
}

export function resolveIsDark(theme: ThemePreference): boolean {
  if (theme === "dark") return true;
  if (theme === "light") return false;
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function applyTheme(theme: ThemePreference): void {
  const isDark = resolveIsDark(theme);
  document.documentElement.classList.toggle("dark", isDark);
  document.documentElement.style.colorScheme = isDark ? "dark" : "light";
}

export function setStoredTheme(theme: ThemePreference): void {
  localStorage.setItem(THEME_KEY, theme);
  applyTheme(theme);
}

/** Inlined into the root layout to set the class before hydration, avoiding a flash of the wrong theme. */
export const THEME_INIT_SCRIPT = `
(function() {
  try {
    var theme = localStorage.getItem(${JSON.stringify(THEME_KEY)}) || "system";
    var isDark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", isDark);
    document.documentElement.style.colorScheme = isDark ? "dark" : "light";
  } catch (e) {}
})();
`;
