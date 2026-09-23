"use client";

import Link from "next/link";
import { useState, useRef, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowRight, ChevronDown, History, LogOut, Menu, Radio, Settings, Sparkles, X } from "lucide-react";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { api, type AuthUser } from "@/lib/api";
import { useAuthStore } from "@/stores/auth-store";
import { KothaLogo } from "@/components/ui/kotha-logo";
import { ConfirmModal } from "@/components/ui/confirm-modal";

interface AppHeaderProps {
  user?: AuthUser | null;
}

export function AppHeader({ user: propUser }: AppHeaderProps) {
  const t = useTranslations("common");
  const pathname = usePathname();
  const router = useRouter();
  const storeUser = useAuthStore((state) => state.user);
  const accessToken = useAuthStore((state) => state.accessToken);
  const clearAuth = useAuthStore((state) => state.clearAuth);

  const currentUser = propUser !== undefined ? propUser : storeUser;
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isStudioMenuOpen, setIsStudioMenuOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const studioMenuRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);

  const isStudioActive =
    pathname === "/studio" ||
    pathname.startsWith("/studio/") ||
    pathname === "/live" ||
    pathname.startsWith("/live/") ||
    pathname === "/history" ||
    pathname.startsWith("/history/");
  const isChatActive = pathname === "/chat" || pathname.startsWith("/chat/");
  const isAssistantActive =
    pathname === "/assistant" || pathname.startsWith("/assistant/");

  let currentStudioLabel = t("navStudio");

  if (pathname === "/live" || pathname.startsWith("/live/")) {
    currentStudioLabel = t("navLive");
  } else if (pathname === "/history" || pathname.startsWith("/history/")) {
    currentStudioLabel = t("navHistory");
  } else if (pathname === "/studio" || pathname.startsWith("/studio/")) {
    currentStudioLabel = t("navStudio");
  }

  // Close mobile drawer on route navigation
  const [prevPathname, setPrevPathname] = useState(pathname);
  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    setIsMobileMenuOpen(false);
  }

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        profileRef.current &&
        !profileRef.current.contains(event.target as Node)
      ) {
        setIsProfileOpen(false);
      }
      if (
        studioMenuRef.current &&
        !studioMenuRef.current.contains(event.target as Node)
      ) {
        setIsStudioMenuOpen(false);
      }
      if (
        headerRef.current &&
        !headerRef.current.contains(event.target as Node)
      ) {
        setIsMobileMenuOpen(false);
      }
    }
    if (isProfileOpen || isStudioMenuOpen || isMobileMenuOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      return () =>
        document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [isProfileOpen, isStudioMenuOpen, isMobileMenuOpen]);

  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);
  const showAvatar = Boolean(
    currentUser?.avatarUrl && failedAvatarUrl !== currentUser.avatarUrl,
  );

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsProfileOpen(false);
        setIsStudioMenuOpen(false);
        setIsMobileMenuOpen(false);
      }
    }
    if (isProfileOpen || isStudioMenuOpen || isMobileMenuOpen) {
      document.addEventListener("keydown", handleKeyDown);
      return () => document.removeEventListener("keydown", handleKeyDown);
    }
  }, [isProfileOpen, isStudioMenuOpen, isMobileMenuOpen]);

  const displayName =
    currentUser?.name?.trim() ||
    currentUser?.email?.trim() ||
    currentUser?.phone?.trim() ||
    "User";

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
    <>
      <header ref={headerRef} className="relative z-50 flex w-full flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card/85 dark:bg-[#0c0808]/90 backdrop-blur-xl px-3 py-2 sm:px-4 md:px-6 shadow-xl transition-all duration-300 hover:border-primary/30 hover:shadow-primary/5 text-foreground">
      {/* Brand Logo & Wordmark */}
      <div className="flex items-center gap-4 lg:gap-6">
        <Link
          href="/"
          className="flex items-center transition-all duration-300 hover:scale-105 active:scale-95 group"
          aria-label="Kotha Home"
        >
          <KothaLogo size="sm" variant="full" label={t("appName")} />
        </Link>
      </div>

      {/* Navigation Links - 3 Core Pillars: Studio, Chat, AI Assistant */}
      <nav className="hidden items-center gap-1.5 md:flex p-1 rounded-full border border-border bg-surface-container-low/70 backdrop-blur-md shadow-inner">
        {/* 1. Studio with Dropdown */}
        <div
          ref={studioMenuRef}
          className="relative"
          onMouseEnter={() => setIsStudioMenuOpen(true)}
          onMouseLeave={() => setIsStudioMenuOpen(false)}
        >
          <button
            type="button"
            onClick={() => setIsStudioMenuOpen((prev) => !prev)}
            aria-expanded={isStudioMenuOpen}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full font-label-md text-xs font-semibold transition-all duration-200 cursor-pointer ${
              isStudioActive
                ? "bg-primary/10 text-primary dark:bg-white/[0.12] dark:text-white shadow-sm border border-primary/20 dark:border-white/10"
                : "text-muted-foreground hover:text-foreground hover:bg-surface-container hover:scale-105 active:scale-95"
            }`}
          >
            <span>{currentStudioLabel}</span>
            <ChevronDown
              className={`h-3 w-3 text-muted-foreground transition-transform duration-200 ${
                isStudioMenuOpen ? "rotate-180 text-foreground" : ""
              }`}
            />
          </button>

          {/* Studio Dropdown */}
          {isStudioMenuOpen && (
            <div className="absolute left-0 top-full pt-2 z-50 min-w-[250px] animate-in fade-in-0 zoom-in-95 duration-100">
              <div className="overflow-hidden rounded-2xl border border-border bg-card/95 p-1.5 shadow-2xl backdrop-blur-2xl space-y-1">
                <Link
                  href="/studio"
                  onClick={() => setIsStudioMenuOpen(false)}
                  className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs transition-all duration-200 ${
                    pathname === "/studio" || pathname.startsWith("/studio/")
                      ? "bg-primary/10 text-primary dark:bg-white/[0.12] dark:text-white font-medium border-l-2 border-primary"
                      : "text-muted-foreground hover:bg-surface-container hover:text-foreground hover:pl-4"
                  }`}
                >
                  <Sparkles className="h-4 w-4 text-primary shrink-0 transition-transform duration-200 group-hover:scale-110" />
                  <div className="flex flex-col">
                    <span className="font-semibold text-foreground">{t("navStudio")}</span>
                    <span className="text-[10px] text-muted-foreground">Audio enhancement studio</span>
                  </div>
                </Link>

                <Link
                  href="/live"
                  onClick={() => setIsStudioMenuOpen(false)}
                  className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs transition-all duration-200 ${
                    pathname === "/live" || pathname.startsWith("/live/")
                      ? "bg-primary/10 text-primary dark:bg-white/[0.12] dark:text-white font-medium border-l-2 border-primary"
                      : "text-muted-foreground hover:bg-surface-container hover:text-foreground hover:pl-4"
                  }`}
                >
                  <Radio className="h-4 w-4 text-rose-400 shrink-0 transition-transform duration-200 group-hover:scale-110" />
                  <div className="flex flex-col">
                    <span className="font-semibold text-foreground">{t("navLive")}</span>
                    <span className="text-[10px] text-muted-foreground">Real-time microphone stream</span>
                  </div>
                </Link>

                <Link
                  href="/history"
                  onClick={() => setIsStudioMenuOpen(false)}
                  className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs transition-all duration-200 ${
                    pathname === "/history" || pathname.startsWith("/history/")
                      ? "bg-primary/10 text-primary dark:bg-white/[0.12] dark:text-white font-medium border-l-2 border-primary"
                      : "text-muted-foreground hover:bg-surface-container hover:text-foreground hover:pl-4"
                  }`}
                >
                  <History className="h-4 w-4 text-sky-400 shrink-0 transition-transform duration-200 group-hover:scale-110" />
                  <div className="flex flex-col">
                    <span className="font-semibold text-foreground">{t("navHistory")}</span>
                    <span className="text-[10px] text-muted-foreground">Saved audios & transcripts</span>
                  </div>
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* 2. Chat */}
        <Link
          href="/chat"
          className={`px-3.5 py-1.5 rounded-full font-label-md text-xs font-semibold transition-all duration-200 cursor-pointer ${
            isChatActive
              ? "bg-primary/10 text-primary dark:bg-white/[0.12] dark:text-white shadow-sm border border-primary/20 dark:border-white/10"
              : "text-muted-foreground hover:text-foreground hover:bg-surface-container hover:scale-105 active:scale-95"
          }`}
        >
          {t("navChat")}
        </Link>

        {/* 3. AI Assistant */}
        <Link
          href="/assistant"
          className={`px-3.5 py-1.5 rounded-full font-label-md text-xs font-semibold transition-all duration-200 cursor-pointer ${
            isAssistantActive
              ? "bg-primary/10 text-primary dark:bg-white/[0.12] dark:text-white shadow-sm border border-primary/20 dark:border-white/10"
              : "text-muted-foreground hover:text-foreground hover:bg-surface-container hover:scale-105 active:scale-95"
          }`}
        >
          {t("navAssistant")}
        </Link>
      </nav>

      {/* Trailing Actions & Icons */}
      <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
        {/* Language Switcher */}
        <LocaleSwitcher />

        {/* User Profile Menu or Guest Login/Signup */}
        {currentUser ? (
          <div ref={profileRef} className="relative inline-block text-left">
            <button
              type="button"
              onClick={() => setIsProfileOpen((prev) => !prev)}
              aria-haspopup="true"
              aria-expanded={isProfileOpen}
              className="flex items-center gap-2 rounded-full border border-border bg-surface-container/60 py-1 pl-1 pr-2.5 font-label-md text-sm text-foreground transition-all duration-200 hover:border-primary/40 hover:bg-surface-container hover:scale-105 active:scale-95 cursor-pointer shadow-sm focus:outline-none focus:ring-1 focus:ring-primary"
            >
              {/* Avatar Picture or Fallback Initials */}
              {showAvatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`${api.avatarUrl(currentUser.id)}?v=${encodeURIComponent(currentUser.avatarUrl || "")}`}
                  alt={displayName}
                  onError={() => setFailedAvatarUrl(currentUser.avatarUrl)}
                  className="h-6 w-6 rounded-full object-cover ring-1 ring-border"
                />
              ) : (
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/20 text-[11px] font-bold text-primary ring-1 ring-primary/40">
                  {displayName.charAt(0).toUpperCase()}
                </div>
              )}

              {/* Display Name */}
              <span className="max-w-[110px] truncate text-xs font-medium text-foreground sm:max-w-[160px]">
                {displayName}
              </span>

              <ChevronDown
                className={`h-3 w-3 text-muted-foreground transition-transform duration-200 ${
                  isProfileOpen ? "rotate-180 text-foreground" : ""
                }`}
              />
            </button>

            {/* Smart Profile Dropdown */}
            {isProfileOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full mt-2 z-50 min-w-[220px] overflow-hidden rounded-xl border border-border bg-card/95 p-1.5 shadow-2xl backdrop-blur-xl animate-in fade-in-0 zoom-in-95 duration-100"
              >
                {/* User Info Header */}
                <div className="flex items-center gap-3 border-b border-border px-3 py-2.5">
                  {showAvatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`${api.avatarUrl(currentUser.id)}?v=${encodeURIComponent(currentUser.avatarUrl || "")}`}
                      alt={displayName}
                      onError={() => setFailedAvatarUrl(currentUser.avatarUrl)}
                      className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-border"
                    />
                  ) : (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/20 text-sm font-bold text-primary ring-1 ring-primary/40">
                      {displayName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="flex min-w-0 flex-col">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {displayName}
                    </p>
                    {currentUser.email && (
                      <p className="truncate font-code-sm text-xs text-muted-foreground">
                        {currentUser.email}
                      </p>
                    )}
                    {!currentUser.email && currentUser.phone && (
                      <p className="truncate font-code-sm text-xs text-muted-foreground">
                        {currentUser.phone}
                      </p>
                    )}
                  </div>
                </div>

                {/* Settings Item */}
                <div className="py-1">
                  <Link
                    href="/settings"
                    onClick={() => setIsProfileOpen(false)}
                    className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-label-md transition-colors ${
                      pathname === "/settings"
                        ? "bg-primary/10 text-primary dark:bg-white/[0.12] dark:text-white font-medium"
                        : "text-muted-foreground hover:bg-surface-container hover:text-foreground"
                    }`}
                  >
                    <Settings className="h-4 w-4 text-muted-foreground" />
                    <span>{t("navSettings")}</span>
                  </Link>
                </div>

                {/* Logout Action */}
                <div className="border-t border-border pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setIsProfileOpen(false);
                      setIsLogoutModalOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-label-md text-red-500 transition-colors hover:bg-red-500/10 hover:text-red-600"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>{t("logout")}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className="rounded-xl border border-border bg-surface-container/60 px-3 py-1.5 font-label-md text-xs font-medium text-foreground transition-all duration-200 hover:border-primary/40 hover:bg-surface-container hover:scale-105 active:scale-95 shadow-sm"
              >
                {t("login")}
              </Link>
              <Link
                href="/signup"
                className="flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 font-label-md text-xs font-semibold text-white shadow-lg shadow-primary/25 transition-all duration-200 hover:bg-primary/90 hover:scale-105 active:scale-95 cursor-pointer"
              >
                <span>{t("getStarted")}</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </Link>
            </div>
          )}

          {/* Mobile Hamburger Menu Toggle */}
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen((prev) => !prev)}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-border bg-surface-container/60 text-muted-foreground hover:text-foreground hover:bg-surface-container hover:scale-105 active:scale-95 md:hidden transition-all cursor-pointer shadow-sm"
            aria-label="Toggle navigation menu"
            aria-expanded={isMobileMenuOpen}
          >
            {isMobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>

        {/* Mobile Navigation Drawer */}
        {isMobileMenuOpen && (
          <div className="w-full border-t border-border pt-3 pb-1 md:hidden animate-in fade-in-0 slide-in-from-top-2 duration-150">
            <div className="flex flex-col gap-1">
              <div className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                {t("navStudio")}
              </div>
              <Link
                href="/studio"
                onClick={() => setIsMobileMenuOpen(false)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs transition-colors ${
                  pathname === "/studio" || pathname.startsWith("/studio/")
                    ? "bg-primary/10 text-primary dark:bg-white/[0.12] dark:text-white font-semibold"
                    : "text-muted-foreground hover:bg-surface-container hover:text-foreground"
                }`}
              >
                <Sparkles className="h-4 w-4 text-primary" />
                <div className="flex flex-col">
                  <span>{t("navStudio")}</span>
                  <span className="text-[10px] text-muted-foreground">Audio enhancement studio</span>
                </div>
              </Link>

              <Link
                href="/live"
                onClick={() => setIsMobileMenuOpen(false)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs transition-colors ${
                  pathname === "/live" || pathname.startsWith("/live/")
                    ? "bg-primary/10 text-primary dark:bg-white/[0.12] dark:text-white font-semibold"
                    : "text-muted-foreground hover:bg-surface-container hover:text-foreground"
                }`}
              >
                <Radio className="h-4 w-4 text-rose-500" />
                <div className="flex flex-col">
                  <span>{t("navLive")}</span>
                  <span className="text-[10px] text-muted-foreground">Real-time microphone stream</span>
                </div>
              </Link>

              <Link
                href="/history"
                onClick={() => setIsMobileMenuOpen(false)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs transition-colors ${
                  pathname === "/history" || pathname.startsWith("/history/")
                    ? "bg-primary/10 text-primary dark:bg-white/[0.12] dark:text-white font-semibold"
                    : "text-muted-foreground hover:bg-surface-container hover:text-foreground"
                }`}
              >
                <History className="h-4 w-4 text-sky-500" />
                <div className="flex flex-col">
                  <span>{t("navHistory")}</span>
                  <span className="text-[10px] text-muted-foreground">Saved audios & transcripts</span>
                </div>
              </Link>

              <div className="mt-2 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Communication & AI
              </div>
              <Link
                href="/chat"
                onClick={() => setIsMobileMenuOpen(false)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                  isChatActive
                    ? "bg-primary/10 text-primary dark:bg-white/[0.12] dark:text-white font-semibold"
                    : "text-muted-foreground hover:bg-surface-container hover:text-foreground"
                }`}
              >
                <span className="text-sm">💬</span>
                <span>{t("navChat")}</span>
              </Link>

              <Link
                href="/assistant"
                onClick={() => setIsMobileMenuOpen(false)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                  isAssistantActive
                    ? "bg-primary/10 text-primary dark:bg-white/[0.12] dark:text-white font-semibold"
                    : "text-muted-foreground hover:bg-surface-container hover:text-foreground"
                }`}
              >
                <span className="text-sm">✨</span>
                <span>{t("navAssistant")}</span>
              </Link>

              <Link
                href="/settings"
                onClick={() => setIsMobileMenuOpen(false)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                  pathname === "/settings"
                    ? "bg-primary/20 text-foreground font-semibold"
                    : "text-muted-foreground hover:bg-surface-container hover:text-foreground"
                }`}
              >
                <Settings className="h-4 w-4 text-muted-foreground" />
                <span>{t("navSettings")}</span>
              </Link>

              {currentUser && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    setIsLogoutModalOpen(true);
                  }}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-rose-500 transition-colors hover:bg-rose-500/10 hover:text-rose-600 dark:text-rose-400 dark:hover:text-rose-300"
                >
                  <LogOut className="h-4 w-4" />
                  <span>{t("logout")}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Logout Confirmation Modal */}
      <ConfirmModal
        isOpen={isLogoutModalOpen}
        onClose={() => !isLoggingOut && setIsLogoutModalOpen(false)}
        onConfirm={async () => {
          setIsLoggingOut(true);
          await handleLogout();
          setIsLoggingOut(false);
          setIsLogoutModalOpen(false);
        }}
        title={t("logoutConfirmTitle")}
        description={t("logoutConfirmDesc")}
        confirmText={t("logout")}
        cancelText={t("cancel")}
        variant="danger"
        isLoading={isLoggingOut}
        icon={
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-400 border border-rose-500/20 shadow-lg shadow-rose-500/5">
            <LogOut className="h-6 w-6" />
          </div>
        }
      />
    </>
  );
}
