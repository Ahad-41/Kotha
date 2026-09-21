"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowRight, Settings } from "lucide-react";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { api, type AuthUser } from "@/lib/api";
import { useAuthStore } from "@/stores/auth-store";

interface AppHeaderProps {
  user?: AuthUser | null;
}

const NAV_LINKS = [
  { href: "/studio", label: "Studio" },
  { href: "/live", label: "Live" },
  { href: "/chat", label: "Chat" },
  { href: "/history", label: "History" },
  { href: "/assistant", label: "AI Assistant" },
] as const;

export function AppHeader({ user: propUser }: AppHeaderProps) {
  const t = useTranslations("common");
  const pathname = usePathname();
  const router = useRouter();
  const storeUser = useAuthStore((state) => state.user);
  const accessToken = useAuthStore((state) => state.accessToken);
  const clearAuth = useAuthStore((state) => state.clearAuth);

  const currentUser = propUser !== undefined ? propUser : storeUser;

  async function handleLogout() {
    if (accessToken) {
      await api.logout(accessToken).catch(() => {
        // best-effort: still clear local state and the httpOnly cookie route already does its own cleanup
      });
    }
    clearAuth();
    router.replace("/login");
  }

  return (
    <header className="flex w-full flex-wrap items-center justify-between gap-4 rounded-xl border border-surface-variant bg-surface-container-lowest px-4 py-2.5 md:px-6">
      {/* Brand Wordmark */}
      <div className="flex items-center gap-4 lg:gap-6">
        <Link
          href="/"
          className="flex items-center gap-2 font-headline-sm font-bold tracking-tight text-on-surface uppercase"
        >
          <span className="inline-block h-2.5 w-2.5 bg-primary-container" />
          <span>KOTHA</span>
        </Link>
      </div>

      {/* Navigation Links */}
      <nav className="hidden items-center gap-5 md:flex lg:gap-6">
        {NAV_LINKS.map((link) => {
          const isActive =
            pathname === link.href || pathname.startsWith(`${link.href}/`);

          return (
            <Link
              key={link.href}
              href={link.href}
              className={
                isActive
                  ? "border-b-2 border-primary-container pb-0.5 font-label-md text-label-md text-primary font-medium"
                  : "border-b-2 border-transparent pb-0.5 font-label-md text-label-md text-outline transition-colors hover:text-on-surface"
              }
            >
              {link.label}
            </Link>
          );
        })}
      </nav>

      {/* Trailing Actions & Icons */}
      <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
        {/* Language Switcher */}
        <LocaleSwitcher />

        {/* Settings Icon Link */}
        <Link
          href="/settings"
          className={`flex items-center justify-center rounded border border-[#262626] bg-[#141113] p-1.5 text-outline transition-colors hover:text-on-surface ${
            pathname === "/settings" ? "border-primary-container text-white" : ""
          }`}
          title="Settings"
        >
          <Settings className="h-[18px] w-[18px]" />
        </Link>

        {/* User Badge / Actions */}
        {currentUser ? (
          <div className="flex items-center gap-2">
            <span className="hidden max-w-[140px] truncate rounded border border-[#262626] bg-[#141113] px-2.5 py-1 font-code-sm text-code-sm text-outline md:block lg:max-w-[200px]">
              {currentUser.email}
            </span>

            <button
              onClick={handleLogout}
              className="rounded border border-[#262626] bg-[#141113] px-3 py-1 font-code-sm text-code-sm text-outline transition-colors hover:border-primary-container hover:text-white"
            >
              {t("logout")}
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className="rounded border border-[#262626] bg-[#141113] px-3 py-1.5 font-label-md text-label-md text-outline transition-colors hover:border-primary-container hover:text-white"
            >
              Log In
            </Link>
            <Link
              href="/signup"
              className="flex items-center gap-1 rounded border-t border-[#8e1528] bg-primary-container px-3.5 py-1.5 font-label-md text-label-md font-medium text-white shadow-sm transition-all hover:bg-[#8e1528]"
            >
              <span>Get Started</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
