"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import {
  AlertTriangle,
  Camera,
  Check,
  Cpu,
  Globe,
  Loader2,
  Mail,
  Monitor,
  Moon,
  Phone,
  Shield,
  Sun,
  Trash2,
  User as UserIcon,
} from "lucide-react";
import { AppHeader } from "@/components/app-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { LOCALE_COOKIE, LOCALES, type Locale } from "@/i18n/config";
import { useAuthBootstrap } from "@/hooks/use-auth-bootstrap";
import { useTheme } from "@/hooks/use-theme";
import { api, ApiError } from "@/lib/api";
import type { ThemePreference } from "@/lib/theme";
import { useAuthStore } from "@/stores/auth-store";

type SettingsTab = "profile" | "preferences" | "ai" | "privacy" | "danger";

const THEME_OPTIONS: Array<{
  id: ThemePreference;
  labelKey: "themeLight" | "themeDark" | "themeSystem";
  icon: typeof Sun;
}> = [
  { id: "dark", labelKey: "themeDark", icon: Moon },
  { id: "light", labelKey: "themeLight", icon: Sun },
  { id: "system", labelKey: "themeSystem", icon: Monitor },
];

function setLocaleCookie(locale: Locale) {
  if (typeof document !== "undefined") {
    document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000`;
  }
}

export default function SettingsPage() {
  const t = useTranslations("settings");
  const tc = useTranslations("common");
  const router = useRouter();
  const { accessToken, user, isLoading } = useAuthBootstrap();
  const clearAuth = useAuthStore((state) => state.clearAuth);
  const setUser = useAuthStore((state) => state.setUser);
  const { theme, setTheme } = useTheme();

  const [activeTab, setActiveTab] = useState<SettingsTab>("profile");
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [nameInput, setNameInput] = useState<string>(() => user?.name ?? "");
  const [phoneInput, setPhoneInput] = useState<string>(() => user?.phone ?? "");
  const [prevUser, setPrevUser] = useState(user);
  if (user !== prevUser) {
    setPrevUser(user);
    if (user) {
      setNameInput(user.name ?? "");
      setPhoneInput(user.phone ?? "");
    }
  }

  const [avatarTimestamp, setAvatarTimestamp] = useState<number>(() => Date.now());
  const [avatarError, setAvatarError] = useState<boolean>(false);
  const [isDeleteAccountModalOpen, setIsDeleteAccountModalOpen] = useState(false);

  useEffect(() => {
    if (!isLoading && !accessToken) {
      router.replace("/login");
    }
  }, [isLoading, accessToken, router]);

  const modelsQuery = useQuery({
    queryKey: ["models", accessToken],
    queryFn: () => api.models(accessToken as string),
    enabled: Boolean(accessToken),
  });

  const modelItems = useMemo(() => {
    const map: Record<string, string> = {};
    modelsQuery.data?.forEach((m) => {
      map[m.id] = m.label;
    });
    return map;
  }, [modelsQuery.data]);

  const selectedModelId =
    user?.defaultModelId ||
    modelsQuery.data?.find((m) => m.isDefault)?.id ||
    modelsQuery.data?.[0]?.id ||
    "";
  const selectedModel = modelsQuery.data?.find((m) => m.id === selectedModelId);

  const updateMutation = useMutation({
    mutationFn: (data: Parameters<typeof api.updateMe>[1]) =>
      api.updateMe(accessToken as string, data),
    onSuccess: (updated) => {
      setUser(updated);
      setMessage({ type: "success", text: t("saved") });
      setTimeout(() => setMessage(null), 3000);
    },
    onError: (err) => {
      const text =
        err instanceof ApiError
          ? err.code === "PHONE_TAKEN"
            ? t("phoneTaken")
            : err.message
          : t("genericError");
      setMessage({ type: "error", text });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => api.deleteMe(accessToken as string),
    onSuccess: async () => {
      await api.logout(accessToken as string).catch(() => undefined);
      clearAuth();
      router.replace("/login");
    },
  });

  const avatarMutation = useMutation({
    mutationFn: (file: File) => api.uploadAvatar(accessToken as string, file),
    onSuccess: (updated) => {
      setUser(updated);
      setAvatarTimestamp(Date.now());
      setAvatarError(false);
      setMessage({ type: "success", text: t("saved") });
      setTimeout(() => setMessage(null), 3000);
    },
    onError: (err) => {
      const text =
        err instanceof ApiError ? err.message : t("avatarUploadError");
      setMessage({ type: "error", text });
    },
  });

  function handleLanguageChange(locale: Locale) {
    setLocaleCookie(locale);
    updateMutation.mutate({ language: locale });
    router.refresh();
  }

  function handleModelChange(modelId: string | null) {
    if (modelId) updateMutation.mutate({ defaultModelId: modelId });
  }

  function handleAvatarChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) avatarMutation.mutate(file);
    e.target.value = "";
  }

  function handleSaveProfile() {
    const updates: { name?: string; phone?: string } = {};
    if (nameInput.trim() !== (user?.name ?? "")) {
      updates.name = nameInput.trim();
    }
    if (phoneInput.trim() !== (user?.phone ?? "")) {
      updates.phone = phoneInput.trim();
    }
    if (Object.keys(updates).length > 0) {
      updateMutation.mutate(updates);
    }
  }

  function handlePrivacyChange(messagePermission: "everyone" | "nobody") {
    updateMutation.mutate({ messagePermission });
  }

  function handleDeleteAccount() {
    setIsDeleteAccountModalOpen(true);
  }

  if (isLoading || !accessToken || !user) {
    return (
      <main className="flex flex-1 items-center justify-center p-4">
        <p className="text-muted-foreground">{tc("loading")}</p>
      </main>
    );
  }

  const isProfileChanged =
    nameInput.trim() !== (user.name ?? "") ||
    phoneInput.trim() !== (user.phone ?? "");

  const tabs = [
    { id: "profile" as SettingsTab, label: t("profile"), icon: UserIcon },
    { id: "preferences" as SettingsTab, label: t("theme"), icon: Globe },
    { id: "ai" as SettingsTab, label: t("defaultModel"), icon: Cpu },
    { id: "privacy" as SettingsTab, label: t("privacy"), icon: Shield },
    { id: "danger" as SettingsTab, label: t("dangerZone"), icon: AlertTriangle },
  ];

  return (
    <div className="min-h-screen bg-background px-3 pt-3 pb-8 text-on-surface selection:bg-primary-container selection:text-white md:px-6 transition-colors duration-300">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-6">
        <AppHeader user={user} />

        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6">
          {/* Page Title & Status */}
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground">
                {t("title")}
              </h1>
              <p className="text-xs text-muted-foreground sm:text-sm">
                {t("subtitle")}
              </p>
            </div>

            {/* Notification Banner */}
            {message && (
              <div
                className={`flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-medium animate-in fade-in slide-in-from-top-2 duration-200 ${
                  message.type === "success"
                    ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                    : "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                }`}
              >
                {message.type === "success" ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5" />
                )}
                <span>{message.text}</span>
              </div>
            )}
          </div>

          {/* Main Settings Canvas */}
          <div className="flex flex-col gap-6 lg:flex-row lg:gap-8">
            {/* Left Settings Sidebar */}
            <aside className="w-full shrink-0 lg:w-60">
              <nav
                aria-label="Settings Categories"
                className="flex overflow-x-auto no-scrollbar gap-1.5 p-1 rounded-2xl border border-border bg-card/80 dark:bg-[#0c0808]/90 backdrop-blur-xl lg:flex-col lg:p-2"
              >
                {tabs.map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  const isDanger = tab.id === "danger";

                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-medium transition-all duration-200 shrink-0 text-left hover:scale-[1.02] active:scale-[0.98] ${
                        isActive
                          ? isDanger
                            ? "bg-rose-500/15 text-rose-600 dark:text-rose-300 font-semibold border border-rose-500/20 shadow-sm"
                            : "bg-primary/10 text-primary dark:bg-white/[0.12] dark:text-white font-semibold shadow-md border border-primary/20 dark:border-white/[0.1] pl-4"
                          : isDanger
                          ? "text-rose-500 hover:bg-rose-500/10 hover:text-rose-600 dark:text-rose-400/80 dark:hover:text-rose-300"
                          : "text-muted-foreground hover:text-foreground hover:bg-surface-container"
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 ${
                          isActive
                            ? isDanger
                              ? "text-rose-400"
                              : "text-primary"
                            : isDanger
                            ? "text-rose-400/80"
                            : "text-muted-foreground"
                        }`}
                      />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </nav>
            </aside>

            {/* Right Settings Content Panel */}
            <div className="flex-1 min-w-0">
              <div className="rounded-2xl border border-border bg-card/80 dark:bg-[#0c0808]/90 backdrop-blur-xl p-4 sm:p-6 md:p-8 shadow-2xl space-y-6">
                {/* 1. Profile & Account */}
                {activeTab === "profile" && (
                  <div className="space-y-6 animate-in fade-in duration-150">
                    <div className="border-b border-border pb-4">
                      <h2 className="text-base font-semibold text-foreground">
                        {t("profile")}
                      </h2>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Manage your public profile identity and contact information.
                      </p>
                    </div>

                    {/* Avatar Upload */}
                    <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                      <div className="relative group w-20 h-20 shrink-0">
                        <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-primary/10 text-2xl font-bold text-primary ring-2 ring-border group-hover:ring-primary/50 transition-all">
                          {user.avatarUrl && !avatarError ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              key={avatarTimestamp}
                              src={`${api.avatarUrl(user.id)}?t=${avatarTimestamp}`}
                              alt={user.name}
                              onError={() => setAvatarError(true)}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            user.name.charAt(0).toUpperCase()
                          )}
                        </div>

                        {/* Hover Overlay */}
                        <label
                          htmlFor="avatar-upload"
                          className="absolute inset-0 flex flex-col items-center justify-center rounded-full bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer text-white text-[10px] font-medium backdrop-blur-[2px]"
                        >
                          <Camera className="w-5 h-5 mb-0.5" />
                          <span>Change</span>
                        </label>

                        <input
                          id="avatar-upload"
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={handleAvatarChange}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <h3 className="text-sm font-semibold text-foreground">
                          {t("avatar")}
                        </h3>
                        <p className="text-xs text-muted-foreground max-w-md">
                          PNG, JPEG, or WebP up to 5MB. Click the avatar or button to upload.
                        </p>
                        <Button
                          size="sm"
                          variant="outline"
                          type="button"
                          disabled={avatarMutation.isPending}
                          onClick={() =>
                            document.getElementById("avatar-upload")?.click()
                          }
                          className="h-8 text-xs font-medium rounded-xl border-border bg-surface-container hover:bg-surface-container-high text-foreground"
                        >
                          {avatarMutation.isPending ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
                          ) : (
                            <Camera className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" />
                          )}
                          <span>{t("changeAvatar")}</span>
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-5 pt-2 sm:grid-cols-2">
                      {/* Name */}
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium text-foreground">
                          Full Name
                        </Label>
                        <input
                          type="text"
                          value={nameInput}
                          onChange={(e) => setNameInput(e.target.value)}
                          placeholder="Your Name"
                          className="w-full rounded-xl border border-border bg-surface-container px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary/50 transition-all"
                        />
                      </div>

                      {/* Phone */}
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium text-foreground">
                          {t("phone")}
                        </Label>
                        <div className="relative">
                          <input
                            type="tel"
                            value={phoneInput}
                            onChange={(e) => setPhoneInput(e.target.value)}
                            placeholder={t("phonePlaceholder")}
                            className="w-full rounded-xl border border-border bg-surface-container pl-9 pr-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary/50 transition-all"
                          />
                          <Phone className="w-4 h-4 text-muted-foreground absolute left-3 top-3" />
                        </div>
                      </div>
                    </div>

                    {/* Email (Read-only) */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium text-foreground">
                        {t("email")}
                      </Label>
                      <div className="relative max-w-md">
                        <input
                          type="email"
                          readOnly
                          value={user.email}
                          className="w-full rounded-xl border border-border bg-surface-container-low pl-9 pr-24 py-2.5 text-sm text-muted-foreground cursor-not-allowed"
                        />
                        <Mail className="w-4 h-4 text-muted-foreground absolute left-3 top-3" />
                        <span className="absolute right-3 top-2.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                          Primary
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Email is bound to your account credentials.
                      </p>
                    </div>

                    {/* Save Button for Profile Changes */}
                    {isProfileChanged && (
                      <div className="pt-3 border-t border-border flex items-center justify-end">
                        <Button
                          onClick={handleSaveProfile}
                          disabled={updateMutation.isPending}
                          className="gap-2 rounded-xl bg-primary text-white hover:bg-primary/90 text-xs font-semibold h-9 px-4 shadow-lg shadow-primary/20"
                        >
                          {updateMutation.isPending ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          <span>Save Changes</span>
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {/* 2. Preferences & Theme */}
                {activeTab === "preferences" && (
                  <div className="space-y-6 animate-in fade-in duration-150">
                    <div className="border-b border-border pb-4">
                      <h2 className="text-base font-semibold text-foreground">
                        Preferences
                      </h2>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Customize language and interface appearance.
                      </p>
                    </div>

                    {/* Language Selection */}
                    <div className="space-y-2.5">
                      <Label className="text-xs font-medium text-foreground">
                        {t("language")}
                      </Label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md">
                        {LOCALES.map((code) => {
                          const isSelected = user.language === code;
                          const title = code === "bn" ? "বাংলা (Bangla)" : "English (US)";

                          return (
                            <button
                              key={code}
                              type="button"
                              onClick={() => handleLanguageChange(code)}
                              className={`hover-card-lift flex items-center justify-between p-3 rounded-xl border text-xs font-medium active:scale-[0.97] transition-all ${
                                isSelected
                                  ? "border-primary bg-primary/10 text-primary dark:text-white font-semibold ring-1 ring-primary/40 shadow-sm"
                                  : "border-border bg-surface-container text-muted-foreground hover:text-foreground hover:bg-surface-container-high"
                              }`}
                            >
                              <div className="flex items-center gap-2.5">
                                <Globe className={`w-4 h-4 ${isSelected ? "text-primary" : "text-muted-foreground"}`} />
                                <span>{title}</span>
                              </div>
                              {isSelected && <Check className="w-4 h-4 text-primary" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Theme Mode */}
                    <div className="space-y-2.5 pt-2">
                      <Label className="text-xs font-medium text-foreground">
                        {t("theme")}
                      </Label>
                      <div className="grid grid-cols-3 gap-3 max-w-md">
                        {THEME_OPTIONS.map((item) => {
                          const Icon = item.icon;
                          const isSelected = theme === item.id;

                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setTheme(item.id)}
                              className={`hover-card-lift flex flex-col items-center justify-center p-3 rounded-xl border text-xs font-medium gap-2 active:scale-[0.97] transition-all ${
                                isSelected
                                  ? "border-primary bg-primary/10 text-primary dark:text-white font-semibold ring-1 ring-primary/40 shadow-sm"
                                  : "border-border bg-surface-container text-muted-foreground hover:text-foreground hover:bg-surface-container-high"
                              }`}
                            >
                              <Icon className={`w-5 h-5 ${isSelected ? "text-primary" : "text-muted-foreground"}`} />
                              <span>{t(item.labelKey)}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* 3. Speech AI Model */}
                {activeTab === "ai" && (
                  <div className="space-y-6 animate-in fade-in duration-150">
                    <div className="border-b border-border pb-4">
                      <h2 className="text-base font-semibold text-foreground">
                        Speech AI Engine
                      </h2>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Select default neural network model for voice denoising and enhancement.
                      </p>
                    </div>

                    <div className="space-y-3 max-w-lg">
                      <Label className="text-xs font-medium text-foreground">
                        {t("defaultModel")}
                      </Label>

                      {modelsQuery.isLoading ? (
                        <Skeleton className="h-11 w-full rounded-xl bg-surface-container" />
                      ) : modelsQuery.isError ? (
                        <Alert variant="destructive">
                          <AlertDescription className="flex items-center justify-between gap-3 text-xs">
                            <span>{tc("loadError")}</span>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => modelsQuery.refetch()}
                              className="h-7 text-xs"
                            >
                              {tc("retry")}
                            </Button>
                          </AlertDescription>
                        </Alert>
                      ) : (
                        <div className="space-y-3">
                          <Select
                            items={modelItems}
                            value={selectedModelId}
                            onValueChange={(val) => {
                              if (val) handleModelChange(val);
                            }}
                          >
                            <SelectTrigger className="w-full h-11 rounded-xl border border-border bg-surface-container px-3.5 text-xs text-foreground hover:border-primary/50 focus:border-primary">
                              <SelectValue placeholder={t("chooseModel")} />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl border border-border bg-popover text-popover-foreground shadow-2xl">
                              {modelsQuery.data?.map((m) => (
                                <SelectItem key={m.id} value={m.id} className="py-2.5 px-3 text-xs cursor-pointer hover:bg-surface-container">
                                  <div className="flex items-center justify-between w-full gap-4">
                                    <span className="font-semibold text-foreground">{m.label}</span>
                                    <div className="flex items-center gap-2">
                                      {m.isDefault && (
                                        <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-primary/20 text-primary font-semibold">
                                          Default
                                        </span>
                                      )}
                                      {m.avgRtf !== null && (
                                        <span className="text-[10px] text-muted-foreground font-mono">
                                          {Number(m.avgRtf).toFixed(2)}x RTF
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>

                          {selectedModel && (
                            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 p-3 rounded-xl border border-border bg-surface-container-low text-xs">
                              <div className="flex items-center gap-2">
                                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                                <span className="text-foreground font-medium">{selectedModel.label}</span>
                                {selectedModel.isDefault && (
                                  <span className="text-[10px] text-muted-foreground font-mono">(System Recommended)</span>
                                )}
                              </div>
                              <div className="flex items-center gap-3 text-muted-foreground font-mono text-[11px]">
                                {selectedModel.avgRtf !== null && (
                                  <span>RTF: {Number(selectedModel.avgRtf).toFixed(3)}</span>
                                )}
                                <span>•</span>
                                <span className="text-primary font-sans font-medium">
                                  {selectedModel.supportsStreaming ? "Real-time streaming" : "Batch only"}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      <p className="text-xs text-muted-foreground leading-relaxed">
                        This model will be pre-selected when starting a new enhancement job in Studio or starting a live real-time microphone stream.
                      </p>
                    </div>
                  </div>
                )}

                {/* 4. Privacy & Safety */}
                {activeTab === "privacy" && (
                  <div className="space-y-6 animate-in fade-in duration-150">
                    <div className="border-b border-border pb-4">
                      <h2 className="text-base font-semibold text-foreground">
                        {t("privacy")}
                      </h2>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {t("privacyDescription")}
                      </p>
                    </div>

                    <div className="space-y-3 max-w-lg">
                      <div className="grid grid-cols-1 gap-3">
                        <button
                          type="button"
                          onClick={() => handlePrivacyChange("everyone")}
                          className={`flex items-start justify-between p-4 rounded-xl border text-left transition-all ${
                            user.messagePermission === "everyone"
                              ? "border-primary bg-primary/10 text-primary dark:text-white ring-1 ring-primary/40 shadow-sm"
                              : "border-border bg-surface-container text-muted-foreground hover:text-foreground hover:bg-surface-container-high"
                          }`}
                        >
                          <div className="space-y-1">
                            <span className="text-xs font-semibold text-foreground block">
                              {t("privacyEveryone")}
                            </span>
                            <span className="text-[11px] text-muted-foreground block">
                              Anyone on Kotha can find you and start a conversation with you.
                            </span>
                          </div>
                          {user.messagePermission === "everyone" && (
                            <Check className="w-4 h-4 text-primary shrink-0 ml-3" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => handlePrivacyChange("nobody")}
                          className={`flex items-start justify-between p-4 rounded-xl border text-left transition-all ${
                            user.messagePermission === "nobody"
                              ? "border-primary bg-primary/10 text-primary dark:text-white ring-1 ring-primary/40 shadow-sm"
                              : "border-border bg-surface-container text-muted-foreground hover:text-foreground hover:bg-surface-container-high"
                          }`}
                        >
                          <div className="space-y-1">
                            <span className="text-xs font-semibold text-foreground block">
                              {t("privacyNobody")}
                            </span>
                            <span className="text-[11px] text-muted-foreground block">
                              Nobody new can initiate chats with you. Existing chats remain active.
                            </span>
                          </div>
                          {user.messagePermission === "nobody" && (
                            <Check className="w-4 h-4 text-primary shrink-0 ml-3" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* 5. Danger Zone */}
                {activeTab === "danger" && (
                  <div className="space-y-6 animate-in fade-in duration-150">
                    <div className="border-b border-rose-500/20 pb-4">
                      <h2 className="text-base font-semibold text-rose-500 dark:text-rose-400">
                        {t("dangerZone")}
                      </h2>
                      <p className="text-xs text-rose-600/80 dark:text-rose-400/80 mt-0.5">
                        Irreversible actions that affect your entire account data.
                      </p>
                    </div>

                    <div className="rounded-xl border border-rose-500/20 bg-rose-500/[0.05] p-5 space-y-4">
                      <div className="flex items-start gap-3">
                        <AlertTriangle className="w-5 h-5 text-rose-500 dark:text-rose-400 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <h3 className="text-xs font-bold text-rose-600 dark:text-rose-300">
                            {t("deleteAccount")}
                          </h3>
                          <p className="text-xs text-rose-600/90 dark:text-rose-300/80 leading-relaxed">
                            {t("deleteConfirmBody")}
                          </p>
                        </div>
                      </div>

                      <div className="pt-2">
                        <Button
                          variant="destructive"
                          onClick={handleDeleteAccount}
                          disabled={deleteMutation.isPending}
                          className="gap-2 rounded-xl text-xs font-semibold h-9 px-4 bg-rose-600 hover:bg-rose-700 shadow-lg shadow-rose-900/30"
                        >
                          {deleteMutation.isPending ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                          <span>{t("deleteAccount")}</span>
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </main>
      </div>

      <ConfirmModal
        isOpen={isDeleteAccountModalOpen}
        onClose={() => !deleteMutation.isPending && setIsDeleteAccountModalOpen(false)}
        onConfirm={() => {
          deleteMutation.mutate();
        }}
        title={t("deleteAccount")}
        description={t("deleteConfirmBody")}
        confirmText={t("deleteAccount")}
        cancelText={tc("cancel")}
        variant="danger"
        isLoading={deleteMutation.isPending}
        icon={
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-400 border border-rose-500/20 shadow-lg shadow-rose-500/5">
            <Trash2 className="h-6 w-6" />
          </div>
        }
      />
    </div>
  );
}
