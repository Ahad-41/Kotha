"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState, type ChangeEvent } from "react";
import { AppHeader } from "@/components/app-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { TerminalPanel } from "@/components/ui/terminal-panel";
import { LOCALE_COOKIE, LOCALES, type Locale } from "@/i18n/config";
import { useAuthBootstrap } from "@/hooks/use-auth-bootstrap";
import { useTheme } from "@/hooks/use-theme";
import { api, ApiError } from "@/lib/api";
import type { ThemePreference } from "@/lib/theme";
import { useAuthStore } from "@/stores/auth-store";

const THEME_OPTIONS: ThemePreference[] = ["light", "dark", "system"];

export default function SettingsPage() {
  const t = useTranslations("settings");
  const tc = useTranslations("common");
  const router = useRouter();
  const { accessToken, user, isLoading } = useAuthBootstrap();
  const clearAuth = useAuthStore((state) => state.clearAuth);
  const setUser = useAuthStore((state) => state.setUser);
  const { theme, setTheme } = useTheme();

  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [phoneInput, setPhoneInput] = useState<string | null>(null);
  const [avatarTimestamp, setAvatarTimestamp] = useState<number>(() => Date.now());
  const [avatarError, setAvatarError] = useState<boolean>(false);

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

  const updateMutation = useMutation({
    mutationFn: (data: Parameters<typeof api.updateMe>[1]) => api.updateMe(accessToken as string, data),
    onSuccess: (updated) => {
      setUser(updated);
      setMessage({ type: "success", text: t("saved") });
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
      await api.logout(accessToken as string).catch(() => {
        // best-effort: the account (and its refresh tokens) is already gone
      });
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
    },
    onError: (err) => {
      const text =
        err instanceof ApiError
          ? err.message
          : t("avatarUploadError");
      setMessage({ type: "error", text });
    },
  });

  function handleLanguageChange(locale: Locale) {
    document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000`;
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

  function handleSavePhone() {
    updateMutation.mutate({ phone: (phoneInput ?? user?.phone ?? "").trim() });
  }

  function handlePrivacyChange(messagePermission: "everyone" | "nobody") {
    updateMutation.mutate({ messagePermission });
  }

  function handleDeleteAccount() {
    if (window.confirm(t("deleteConfirmBody"))) {
      deleteMutation.mutate();
    }
  }

  if (isLoading || !accessToken || !user) {
    return (
      <main className="flex flex-1 items-center justify-center p-4">
        <p className="text-muted-foreground">{tc("loading")}</p>
      </main>
    );
  }

  return (
    <div className="dark min-h-screen bg-[#050303] px-4 py-6 text-on-surface selection:bg-primary-container selection:text-white md:px-8">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-8">
        <AppHeader user={user} />

        <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6">

      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>

      <TerminalPanel
        path={`settings/${user.email}`}
        statusLabel={updateMutation.isPending ? "SAVING" : "ACCOUNT"}
        statusTone={updateMutation.isPending ? "active" : "idle"}
      >
        <div className="space-y-6 p-5">
          {message && (
            <Alert variant={message.type === "error" ? "destructive" : "default"}>
              <AlertDescription>{message.text}</AlertDescription>
            </Alert>
          )}

          <div className="space-y-2">
            <Label>{t("profile")}</Label>
            <div className="flex items-center gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/10 text-xl font-semibold text-primary">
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
              <div>
                <input
                  id="avatar-upload"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleAvatarChange}
                />
                <Button
                  size="sm"
                  variant="outline"
                  type="button"
                  disabled={avatarMutation.isPending}
                  onClick={() => document.getElementById("avatar-upload")?.click()}
                >
                  {t("changeAvatar")}
                </Button>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <Label>{t("email")}</Label>
            <p className="text-sm text-muted-foreground">{user.email}</p>
          </div>

          <div className="space-y-2">
            <Label>{t("phone")}</Label>
            <div className="flex gap-2">
              <input
                type="tel"
                value={phoneInput ?? user.phone ?? ""}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder={t("phonePlaceholder")}
                className="flex-1 rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary sm:max-w-xs"
              />
              <Button
                size="sm"
                variant="outline"
                type="button"
                disabled={
                  updateMutation.isPending ||
                  (phoneInput ?? user.phone ?? "").trim() === (user.phone ?? "")
                }
                onClick={handleSavePhone}
              >
                {t("phoneSave")}
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <Label>{t("language")}</Label>
            <Select value={user.language} onValueChange={(value) => handleLanguageChange(value as Locale)}>
              <SelectTrigger className="w-full sm:w-48">
                <SelectValue>{(value: Locale) => (value === "bn" ? "বাংলা" : "English")}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {LOCALES.map((code) => (
                  <SelectItem key={code} value={code}>
                    {code === "bn" ? "বাংলা" : "English"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>{t("theme")}</Label>
            <div className="flex gap-2">
              {THEME_OPTIONS.map((option) => (
                <Button
                  key={option}
                  type="button"
                  variant={theme === option ? "default" : "outline"}
                  size="sm"
                  onClick={() => setTheme(option)}
                >
                  {t(`theme${option.charAt(0).toUpperCase()}${option.slice(1)}` as "themeLight" | "themeDark" | "themeSystem")}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label>{t("privacy")}</Label>
            <p className="text-xs text-muted-foreground">{t("privacyDescription")}</p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant={user.messagePermission === "everyone" ? "default" : "outline"}
                size="sm"
                onClick={() => handlePrivacyChange("everyone")}
              >
                {t("privacyEveryone")}
              </Button>
              <Button
                type="button"
                variant={user.messagePermission === "nobody" ? "default" : "outline"}
                size="sm"
                onClick={() => handlePrivacyChange("nobody")}
              >
                {t("privacyNobody")}
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <Label>{t("defaultModel")}</Label>
            {modelsQuery.isLoading ? (
              <Skeleton className="h-9 w-full sm:w-64" />
            ) : modelsQuery.isError ? (
              <Alert variant="destructive">
                <AlertDescription className="flex items-center justify-between gap-3">
                  <span>{tc("loadError")}</span>
                  <Button variant="outline" size="sm" onClick={() => modelsQuery.refetch()}>
                    {tc("retry")}
                  </Button>
                </AlertDescription>
              </Alert>
            ) : (
              <Select value={user.defaultModelId ?? undefined} onValueChange={handleModelChange}>
                <SelectTrigger className="w-full sm:w-64">
                  <SelectValue placeholder={t("chooseModel")}>
                    {(value: string | null) =>
                      modelsQuery.data?.find((model) => model.id === value)?.label ?? t("chooseModel")
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {modelsQuery.data?.map((model) => (
                    <SelectItem key={model.id} value={model.id}>
                      {model.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <div className="space-y-2 border-t pt-4">
            <Label className="text-destructive">{t("dangerZone")}</Label>
            <Button variant="destructive" onClick={handleDeleteAccount}>
              {t("deleteAccount")}
            </Button>
          </div>
        </div>
      </TerminalPanel>
        </main>
      </div>
    </div>
  );
}
