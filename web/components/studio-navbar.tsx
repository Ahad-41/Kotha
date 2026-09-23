"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { History, Radio, Sparkles } from "lucide-react";

export function StudioNavbar() {
  const t = useTranslations("common");
  const pathname = usePathname();

  const tabs = [
    {
      href: "/studio",
      label: t("navStudio"),
      icon: Sparkles,
      active: pathname === "/studio" || pathname.startsWith("/studio/"),
    },
    {
      href: "/live",
      label: t("navLive"),
      icon: Radio,
      active: pathname === "/live" || pathname.startsWith("/live/"),
    },
    {
      href: "/history",
      label: t("navHistory"),
      icon: History,
      active: pathname === "/history" || pathname.startsWith("/history/"),
    },
  ];

  return (
    <div className="flex items-center justify-start sm:justify-between w-full overflow-x-auto no-scrollbar py-0.5">
      <nav
        aria-label="Studio Navigation"
        className="flex items-center gap-1 sm:gap-1.5 p-1 rounded-xl border border-border bg-card/90 backdrop-blur-md shadow-md shrink-0 min-w-full sm:min-w-0"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all shrink-0 ${
                tab.active
                  ? "bg-primary/10 text-primary dark:bg-white/[0.12] dark:text-white shadow-sm border border-primary/20 dark:border-white/[0.1] font-semibold"
                  : "text-muted-foreground hover:text-foreground hover:bg-surface-container"
              }`}
            >
              <Icon
                className={`w-3.5 h-3.5 shrink-0 ${
                  tab.active ? "text-primary" : "text-muted-foreground"
                }`}
              />
              <span className="whitespace-nowrap">{tab.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
