"use client";

import { useState, useRef, useEffect } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { ChevronDown, Globe, Check } from "lucide-react";
import { LOCALE_COOKIE, LOCALES, type Locale } from "@/i18n/config";

const LOCALE_LABELS: Record<Locale, string> = {
  bn: "বাংলা",
  en: "English",
};

function setLocaleCookie(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000`;
}

export function LocaleSwitcher() {
  const t = useTranslations("common");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  function handleSelect(next: Locale) {
    if (next !== locale) {
      setLocaleCookie(next);
      router.refresh();
    }
    setIsOpen(false);
  }

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [isOpen]);

  // Close on Escape key
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("keydown", handleKeyDown);
      return () => document.removeEventListener("keydown", handleKeyDown);
    }
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative inline-block text-left">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={t("language")}
        className="flex items-center gap-1.5 rounded-xl border border-border bg-surface-container/60 px-2.5 py-1.5 font-label-md text-xs font-medium text-foreground transition-all duration-200 hover:bg-surface-container hover:border-primary/40 hover:scale-105 active:scale-95 cursor-pointer shadow-sm"
      >
        <Globe className="h-3.5 w-3.5 text-muted-foreground shrink-0 transition-transform duration-200 group-hover:rotate-12" />
        <span>{LOCALE_LABELS[locale] || locale}</span>
        <ChevronDown
          className={`ml-1 h-3 w-3 text-muted-foreground transition-transform duration-200 ${
            isOpen ? "rotate-180 text-foreground" : ""
          }`}
        />
      </button>

      {/* Dropdown Menu appearing strictly BELOW the button */}
      {isOpen && (
        <div
          role="listbox"
          aria-label={t("language")}
          className="absolute left-0 top-full mt-1.5 z-50 min-w-[140px] overflow-hidden rounded-xl border border-border bg-card/95 p-1 shadow-2xl backdrop-blur-xl animate-in fade-in-0 zoom-in-95 duration-100"
        >
          {LOCALES.map((code) => {
            const isSelected = code === locale;
            return (
              <button
                key={code}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => handleSelect(code)}
                className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-xs font-label-md transition-all duration-150 text-left cursor-pointer ${
                  isSelected
                    ? "bg-primary/10 text-primary font-semibold border-l-2 border-primary"
                    : "text-muted-foreground hover:bg-surface-container hover:text-foreground hover:pl-3.5"
                }`}
              >
                <span>{LOCALE_LABELS[code]}</span>
                {isSelected && (
                  <Check className="h-3.5 w-3.5 text-primary shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
