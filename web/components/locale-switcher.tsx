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
        className="flex items-center gap-2 rounded border border-[#333333] bg-[#141113] px-3 py-1.5 font-label-md text-sm font-medium text-neutral-200 transition-colors hover:border-neutral-500 hover:text-white focus:outline-none focus:ring-1 focus:ring-primary"
      >
        <Globe className="h-3.5 w-3.5 text-neutral-400 shrink-0" />
        <span>{LOCALE_LABELS[locale] || locale}</span>
        <ChevronDown
          className={`ml-2 h-3.5 w-3.5 text-neutral-400 transition-transform duration-200 ${
            isOpen ? "rotate-180 text-white" : ""
          }`}
        />
      </button>

      {/* Dropdown Menu appearing strictly BELOW the button */}
      {isOpen && (
        <div
          role="listbox"
          aria-label={t("language")}
          className="absolute right-0 top-full mt-2 z-50 min-w-[140px] overflow-hidden rounded-lg border border-[#333333] bg-[#141113] p-1.5 shadow-2xl backdrop-blur-md animate-in fade-in-0 zoom-in-95 duration-100"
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
                className={`flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-sm font-label-md transition-colors text-left ${
                  isSelected
                    ? "bg-primary/20 text-white font-semibold"
                    : "text-neutral-300 hover:bg-[#221c1f] hover:text-white"
                }`}
              >
                <span>{LOCALE_LABELS[code]}</span>
                {isSelected && (
                  <Check className="h-3.5 w-3.5 text-primary-container shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
