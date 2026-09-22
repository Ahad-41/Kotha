"use client";

import Link from "next/link";
import { useState, useRef, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowRight, ChevronDown, History, LogOut, Radio, Settings, Sparkles } from "lucide-react";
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
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const studioMenuRef = useRef<HTMLDivElement>(null);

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
  let currentStudioHref = "/studio";

  if (pathname === "/live" || pathname.startsWith("/live/")) {
    currentStudioLabel = t("navLive");
    currentStudioHref = "/live";
  } else if (pathname === "/history" || pathname.startsWith("/history/")) {
    currentStudioLabel = t("navHistory");
    currentStudioHref = "/history";
  } else if (pathname === "/studio" || pathname.startsWith("/studio/")) {
    currentStudioLabel = t("navStudio");
    currentStudioHref = "/studio";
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
    }
    if (isProfileOpen || isStudioMenuOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      return () =>
        document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [isProfileOpen, isStudioMenuOpen]);

  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);
  const showAvatar = Boolean(
    currentUser?.avatarUrl && failedAvatarUrl !== currentUser.avatarUrl,
  );

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsProfileOpen(false);
        setIsStudioMenuOpen(false);
      }
    }
    if (isProfileOpen || isStudioMenuOpen) {
      document.addEventListener("keydown", handleKeyDown);
      return () => document.removeEventListener("keydown", handleKeyDown);
    }
  }, [isProfileOpen, isStudioMenuOpen]);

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
    <header className="flex w-full flex-wrap items-center justify-between gap-4 rounded-xl border border-surface-variant bg-surface-container-lowest px-4 py-2.5 md:px-6">
      {/* Brand Logo & Wordmark */}
      <div className="flex items-center gap-4 lg:gap-6">
        <Link
          href="/"
          className="flex items-center transition-opacity hover:opacity-90"
          aria-label="Kotha Home"
        >
          <KothaLogo size="sm" variant="full" label={t("appName")} />
        </Link>
      </div>

      {/* Navigation Links - 3 Core Pillars: Studio, Chat, AI Assistant */}
      <nav className="hidden items-center gap-6 md:flex lg:gap-8">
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
            className={`flex items-center gap-1.5 border-b-2 pb-0.5 font-label-md text-label-md transition-colors ${
              isStudioActive
                ? "border-primary-container text-white font-semibold"
                : "border-transparent text-neutral-300 hover:text-white"
            }`}
          >
            <span>{currentStudioLabel}</span>
            <ChevronDown
              className={`h-3 w-3 text-neutral-400 transition-transform duration-150 ${
                isStudioMenuOpen ? "rotate-180 text-white" : ""
              }`}
            />
          </button>

          {/* Studio Dropdown */}
          {isStudioMenuOpen && (
            <div className="absolute left-0 top-full pt-1.5 z-50 min-w-[240px] animate-in fade-in-0 zoom-in-95 duration-100">
              <div className="overflow-hidden rounded-xl border border-white/10 bg-[#141113] p-1.5 shadow-2xl backdrop-blur-xl space-y-0.5">
                <Link
                  href="/studio"
                  onClick={() => setIsStudioMenuOpen(false)}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs transition-colors ${
                    pathname === "/studio" || pathname.startsWith("/studio/")
                      ? "bg-white/[0.1] text-white font-medium"
                      : "text-neutral-300 hover:bg-white/[0.05] hover:text-white"
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  <div className="flex flex-col">
                    <span className="font-semibold">{t("navStudio")}</span>
                    <span className="text-[10px] text-neutral-400">Audio enhancement studio</span>
                  </div>
                </Link>

                <Link
                  href="/live"
                  onClick={() => setIsStudioMenuOpen(false)}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs transition-colors ${
                    pathname === "/live" || pathname.startsWith("/live/")
                      ? "bg-white/[0.1] text-white font-medium"
                      : "text-neutral-300 hover:bg-white/[0.05] hover:text-white"
                  }`}
                >
                  <Radio className="h-3.5 w-3.5 text-rose-400" />
                  <div className="flex flex-col">
                    <span className="font-semibold">{t("navLive")}</span>
                    <span className="text-[10px] text-neutral-400">Real-time microphone stream</span>
                  </div>
                </Link>

                <Link
                  href="/history"
                  onClick={() => setIsStudioMenuOpen(false)}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs transition-colors ${
                    pathname === "/history" || pathname.startsWith("/history/")
                      ? "bg-white/[0.1] text-white font-medium"
                      : "text-neutral-300 hover:bg-white/[0.05] hover:text-white"
                  }`}
                >
                  <History className="h-3.5 w-3.5 text-sky-400" />
                  <div className="flex flex-col">
                    <span className="font-semibold">{t("navHistory")}</span>
                    <span className="text-[10px] text-neutral-400">Saved audios & transcripts</span>
                  </div>
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* 2. Chat */}
        <Link
          href="/chat"
          className={`border-b-2 pb-0.5 font-label-md text-label-md transition-colors ${
            isChatActive
              ? "border-primary-container text-white font-semibold"
              : "border-transparent text-neutral-300 hover:text-white"
          }`}
        >
          {t("navChat")}
        </Link>

        {/* 3. AI Assistant */}
        <Link
          href="/assistant"
          className={`border-b-2 pb-0.5 font-label-md text-label-md transition-colors ${
            isAssistantActive
              ? "border-primary-container text-white font-semibold"
              : "border-transparent text-neutral-300 hover:text-white"
          }`}
        >
          {t("navAssistant")}
        </Link>
      </nav>

      {/* Trailing Actions & Icons */}
      <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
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
              className="flex items-center gap-2 rounded-full border border-[#333333] bg-[#141113] py-1 pl-1 pr-2.5 font-label-md text-sm text-neutral-200 transition-colors hover:border-neutral-500 hover:text-white focus:outline-none focus:ring-1 focus:ring-primary"
            >
              {/* Avatar Picture or Fallback Initials */}
              {showAvatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`${api.avatarUrl(currentUser.id)}?v=${encodeURIComponent(currentUser.avatarUrl || "")}`}
                  alt={displayName}
                  onError={() => setFailedAvatarUrl(currentUser.avatarUrl)}
                  className="h-6 w-6 rounded-full object-cover ring-1 ring-[#333333]"
                />
              ) : (
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/30 text-[11px] font-bold text-white ring-1 ring-primary/50">
                  {displayName.charAt(0).toUpperCase()}
                </div>
              )}

              {/* Display Name */}
              <span className="max-w-[110px] truncate text-xs font-medium text-neutral-200 sm:max-w-[160px]">
                {displayName}
              </span>

              <ChevronDown
                className={`h-3 w-3 text-neutral-400 transition-transform duration-200 ${
                  isProfileOpen ? "rotate-180 text-white" : ""
                }`}
              />
            </button>

            {/* Smart Profile Dropdown */}
            {isProfileOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full mt-2 z-50 min-w-[220px] overflow-hidden rounded-xl border border-white/10 bg-[#141113] p-1.5 shadow-2xl backdrop-blur-xl animate-in fade-in-0 zoom-in-95 duration-100"
              >
                {/* User Info Header */}
                <div className="flex items-center gap-3 border-b border-[#262626] px-3 py-2.5">
                  {showAvatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`${api.avatarUrl(currentUser.id)}?v=${encodeURIComponent(currentUser.avatarUrl || "")}`}
                      alt={displayName}
                      onError={() => setFailedAvatarUrl(currentUser.avatarUrl)}
                      className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-[#333333]"
                    />
                  ) : (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/30 text-sm font-bold text-white ring-1 ring-primary/50">
                      {displayName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="flex min-w-0 flex-col">
                    <p className="truncate text-sm font-semibold text-white">
                      {displayName}
                    </p>
                    {currentUser.email && (
                      <p className="truncate font-code-sm text-xs text-neutral-400">
                        {currentUser.email}
                      </p>
                    )}
                    {!currentUser.email && currentUser.phone && (
                      <p className="truncate font-code-sm text-xs text-neutral-400">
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
                        ? "bg-primary/20 text-white font-medium"
                        : "text-neutral-300 hover:bg-[#221c1f] hover:text-white"
                    }`}
                  >
                    <Settings className="h-4 w-4 text-neutral-400" />
                    <span>{t("navSettings")}</span>
                  </Link>
                </div>

                {/* Logout Action */}
                <div className="border-t border-[#262626] pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setIsProfileOpen(false);
                      setIsLogoutModalOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-label-md text-red-400 transition-colors hover:bg-red-500/10 hover:text-red-300"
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
              className="rounded border border-[#333333] bg-[#141113] px-3 py-1.5 font-label-md text-label-md text-neutral-200 transition-colors hover:border-primary-container hover:text-white"
            >
              {t("login")}
            </Link>
            <Link
              href="/signup"
              className="flex items-center gap-1 rounded border-t border-[#8e1528] bg-primary-container px-3.5 py-1.5 font-label-md text-label-md font-medium text-white shadow-sm transition-all hover:bg-[#8e1528]"
            >
              <span>{t("getStarted")}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}
      </div>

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
    </header>
  );
}
