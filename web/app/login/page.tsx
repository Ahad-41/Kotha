"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ArrowRight, Lock, Mail } from "lucide-react";
import { AppHeader } from "@/components/app-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { api, ApiError } from "@/lib/api";
import { useAuthStore } from "@/stores/auth-store";
import { KothaLogo } from "@/components/ui/kotha-logo";

export default function LoginPage() {
  const t = useTranslations("auth");
  const tc = useTranslations("common");
  const router = useRouter();
  const setAuth = useAuthStore((state) => state.setAuth);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const result = await api.login({ email, password });
      setAuth(result.accessToken, result.user);
      router.push("/studio");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("genericError"));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="dark min-h-screen bg-[#050303] px-3 pt-3 pb-8 text-on-surface selection:bg-primary-container selection:text-white md:px-6">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-8">
        <AppHeader user={null} />

        <main className="flex flex-1 items-center justify-center py-8">
          {/* Background Frame with Radial Crimson Lighting */}
          <div className="hero-radial-bg relative flex w-full max-w-md flex-col overflow-hidden rounded-[24px] border border-[#262626] p-6 shadow-2xl sm:p-8">
            <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-primary-container to-transparent" />

            {/* Card Header */}
            <div className="mb-6">
              <KothaLogo size="md" variant="icon" className="mb-4" />
              <h1 className="font-headline-sm font-bold text-white">{t("loginTitle")}</h1>
              <p className="font-body-sm text-outline">{t("loginSubtitle")}</p>
            </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="space-y-1.5">
            <label htmlFor="email" className="font-label-md text-label-md text-neutral-300">
              {t("email")}
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-outline" />
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="w-full rounded border border-[#262626] bg-[#141113] py-2 pr-3 pl-9 font-code-md text-code-md text-white placeholder-neutral-500 transition-colors focus:border-primary-container focus:outline-none"
                placeholder="developer@kotha.ai"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="password" className="font-label-md text-label-md text-neutral-300">
              {t("password")}
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-outline" />
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded border border-[#262626] bg-[#141113] py-2 pr-3 pl-9 font-code-md text-code-md text-white placeholder-neutral-500 transition-colors focus:border-primary-container focus:outline-none"
                placeholder="••••••••"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded border-t border-[#8e1528] bg-primary-container py-2.5 font-label-md text-label-md font-medium text-white shadow-sm transition-all hover:bg-[#8e1528] active:scale-95 disabled:opacity-50"
          >
            <span>{isSubmitting ? tc("loading") : t("loginButton")}</span>
            <ArrowRight className="h-4 w-4" />
          </button>

          <div className="pt-3 text-center font-code-sm text-code-sm text-outline">
            {t("noAccount")}{" "}
            <Link
              href="/signup"
              className="text-primary underline underline-offset-4 hover:text-white"
            >
              {t("signupLink")}
            </Link>
          </div>
        </form>
          </div>
        </main>
      </div>
    </div>
  );
}
