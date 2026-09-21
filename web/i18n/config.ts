export const LOCALE_COOKIE = "NEXT_LOCALE";
export const DEFAULT_LOCALE = "bn";
export const LOCALES = ["bn", "en"] as const;
export type Locale = (typeof LOCALES)[number];
