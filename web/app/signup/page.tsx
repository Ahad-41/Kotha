"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ArrowRight, Lock, Mail, User } from "lucide-react";
import { AppHeader } from "@/components/app-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { api, ApiError } from "@/lib/api";
import { useAuthStore } from "@/stores/auth-store";
import { KothaLogo } from "@/components/ui/kotha-logo";

export default function SignupPage() {
  const t = useTranslations("auth");
  const tc = useTranslations("common");
  const router = useRouter();
  const setAuth = useAuthStore((state) => state.setAuth);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const result = await api.signup({ email, password, name });
      setAuth(result.accessToken, result.user);
      router.push("/studio");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("genericError"));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-background px-3 pt-3 pb-8 text-on-surface selection:bg-primary-container selection:text-white md:px-6 transition-colors duration-300">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-8">
        <AppHeader user={null} />

        <main className="flex flex-1 items-center justify-center py-8">
          {/* Background Frame with Radial Crimson Lighting */}
          <div className="hero-radial-bg relative flex w-full max-w-md flex-col overflow-hidden rounded-[20px] sm:rounded-[24px] border border-border bg-card/80 dark:bg-[#0c0808]/90 backdrop-blur-xl p-5 shadow-2xl sm:p-8 transition-all duration-300 hover:border-primary/40 hover:shadow-primary/10">
            <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-primary-container to-transparent" />

            {/* Card Header */}
            <div className="mb-6">
              <KothaLogo size="md" variant="icon" className="mb-4 transition-transform duration-300 hover:scale-105" />
              <h1 className="font-headline-sm font-bold text-foreground">{t("signupTitle")}</h1>
              <p className="font-body-sm text-muted-foreground">{t("signupSubtitle")}</p>
            </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="space-y-1.5">
            <label htmlFor="name" className="font-label-md text-label-md text-foreground">
              {t("name")}
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                id="name"
                type="text"
                autoComplete="name"
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="w-full rounded-xl border border-border bg-surface-container py-2.5 pr-3 pl-9 font-code-md text-code-md text-foreground placeholder:text-muted-foreground transition-all duration-200 focus:border-primary focus:shadow-lg focus:shadow-primary/20 focus:outline-none"
                placeholder="Ahad Rahman"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="email" className="font-label-md text-label-md text-foreground">
              {t("email")}
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="w-full rounded-xl border border-border bg-surface-container py-2.5 pr-3 pl-9 font-code-md text-code-md text-foreground placeholder:text-muted-foreground transition-all duration-200 focus:border-primary focus:shadow-lg focus:shadow-primary/20 focus:outline-none"
                placeholder="developer@kotha.ai"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="password" className="font-label-md text-label-md text-foreground">
              {t("password")}
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                id="password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded-xl border border-border bg-surface-container py-2.5 pr-3 pl-9 font-code-md text-code-md text-foreground placeholder:text-muted-foreground transition-all duration-200 focus:border-primary focus:shadow-lg focus:shadow-primary/20 focus:outline-none"
                placeholder="At least 8 characters"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border-t border-[#8e1528] bg-primary-container py-2.5 font-label-md text-label-md font-medium text-white shadow-lg shadow-primary/20 transition-all duration-200 hover:bg-[#8e1528] hover:scale-[1.01] hover:shadow-primary/35 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
          >
            <span>{isSubmitting ? tc("loading") : t("signupButton")}</span>
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </button>

          <div className="pt-3 text-center font-code-sm text-code-sm text-muted-foreground">
            {t("haveAccount")}{" "}
            <Link
              href="/login"
              className="text-primary underline underline-offset-4 hover:text-primary/80 transition-colors"
            >
              {t("loginLink")}
            </Link>
          </div>
        </form>
          </div>
        </main>
      </div>
    </div>
  );
}
