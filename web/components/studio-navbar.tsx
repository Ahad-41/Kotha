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
    <div className="flex items-center justify-between w-full">
      <nav
        aria-label="Studio Navigation"
        className="flex items-center gap-1.5 p-1 rounded-xl border border-white/[0.08] bg-[#0c0808]/80 backdrop-blur-md shadow-lg shadow-black/20"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                tab.active
                  ? "bg-white/[0.12] text-white shadow-sm border border-white/[0.1]"
                  : "text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]"
              }`}
            >
              <Icon
                className={`w-3.5 h-3.5 ${
                  tab.active ? "text-primary" : "text-zinc-400"
                }`}
              />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
