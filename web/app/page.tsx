"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowRight, MessageSquare, Radio, Sliders } from "lucide-react";
import { AppHeader } from "@/components/app-header";
import { AudioSpectrogramDemo } from "@/components/landing/audio-spectrogram-demo";
import { TiltCard } from "@/components/ui/tilt-card";
import { useAuthBootstrap } from "@/hooks/use-auth-bootstrap";

const FEATURES = [
  { key: "feature1", href: "/studio", icon: Sliders },
  { key: "feature2", href: "/live", icon: Radio },
  { key: "feature3", href: "/chat", icon: MessageSquare },
] as const;

const STEPS = ["step1", "step2", "step3"] as const;

const FOOTER_LINKS = [
  { href: "/studio", labelKey: "navStudio" },
  { href: "/live", labelKey: "navLive" },
  { href: "/chat", labelKey: "navChat" },
  { href: "/history", labelKey: "navHistory" },
  { href: "/settings", labelKey: "navSettings" },
] as const;

export default function HomePage() {
  const t = useTranslations("landing");
  const tc = useTranslations("common");
  const { user } = useAuthBootstrap();

  const primaryHref = user ? "/studio" : "/signup";
  const primaryLabel = user ? tc("navStudio") : t("heroCtaPrimary");
  const secondaryHref = user ? "/live" : "/login";
  const secondaryLabel = user ? tc("navLive") : t("heroCtaSecondary");

  return (
    <div className="min-h-screen bg-background px-3 pt-3 pb-8 text-on-surface selection:bg-primary-container selection:text-white md:px-6 transition-colors duration-300">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-10 md:gap-16">
        <AppHeader user={user} />

        {/* Hero */}
        <div className="hero-radial-bg relative w-full overflow-hidden rounded-[24px] sm:rounded-[32px] border border-border/70 dark:border-[#262626] p-4 py-8 sm:p-6 sm:py-10 md:p-10 lg:p-14 shadow-2xl transition-all duration-300">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-8 xl:gap-12 w-full">
            {/* Left Column: Headlines, CTAs, Feature Chips */}
            <div className="flex flex-col items-center text-center lg:col-span-7 lg:items-start lg:text-left">
              <h1 className="mb-4 sm:mb-5 font-headline-xl text-[28px] xs:text-[34px] sm:text-[46px] md:text-[50px] lg:text-[54px] xl:text-[62px] font-extrabold leading-[1.1] sm:leading-[1.08] tracking-[-0.03em] text-foreground">
                {t("heroTitle")}
              </h1>

              <p className="mb-6 sm:mb-8 max-w-2xl font-body-sm sm:font-body-lg text-sm sm:text-body-lg leading-relaxed text-outline lg:max-w-xl xl:max-w-2xl">
                {t("heroSubtitle")}
              </p>

              <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3.5 lg:justify-start">
                <Link
                  href={primaryHref}
                  className="inline-flex items-center gap-2 rounded-full bg-primary text-white dark:bg-white dark:text-black px-5 py-2.5 sm:px-7 sm:py-3.5 font-label-md text-xs sm:text-label-md font-semibold shadow-lg shadow-primary/20 dark:shadow-white/10 transition-all duration-200 hover:scale-[1.03] active:scale-[0.97]"
                >
                  <span>{primaryLabel}</span>
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </Link>
                <Link
                  href={secondaryHref}
                  className="inline-flex items-center gap-2 rounded-full border border-border bg-card/80 px-5 py-2.5 sm:px-7 sm:py-3.5 font-label-md text-xs sm:text-label-md text-foreground backdrop-blur-sm transition-all duration-200 hover:border-primary hover:shadow-lg hover:shadow-primary/20 hover:scale-[1.03] active:scale-[0.97]"
                >
                  <span>{secondaryLabel}</span>
                </Link>
              </div>

              {/* Performance & Spec Badges */}
              <div className="mt-8 sm:mt-10 grid w-full grid-cols-2 gap-2.5 sm:gap-3 sm:grid-cols-4">
                <div className="hover-card-lift rounded-xl border border-border bg-card/80 p-3 text-left backdrop-blur-sm cursor-default">
                  <div className="font-code-md text-xs font-semibold text-primary">
                    &lt; 25ms
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Real-time Latency
                  </div>
                </div>
                <div className="hover-card-lift rounded-xl border border-border bg-card/80 p-3 text-left backdrop-blur-sm cursor-default">
                  <div className="font-code-md text-xs font-semibold text-foreground">
                    99.2%
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Noise Suppression
                  </div>
                </div>
                <div className="hover-card-lift rounded-xl border border-border bg-card/80 p-3 text-left backdrop-blur-sm cursor-default">
                  <div className="font-code-md text-xs font-semibold text-foreground">
                    DPDFNet v2
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Dual-Path Neural
                  </div>
                </div>
                <div className="hover-card-lift rounded-xl border border-border bg-card/80 p-3 text-left backdrop-blur-sm cursor-default">
                  <div className="font-code-md text-xs font-semibold text-primary">
                    বাংলা + Multi
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Vocal Synthesis
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Interactive Real-Time Acoustic Showcase */}
            <div className="w-full lg:col-span-5">
              <div className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-2xl shadow-primary/5 transition-all duration-300 hover:border-primary/40 hover:shadow-primary/15">
                {/* Showcase Window Header */}
                <div className="flex items-center justify-between border-b border-border bg-surface-container-low px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-primary/80 animate-pulse" />
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-500/80" />
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/80" />
                    <span className="ml-2 font-code-sm text-xs text-muted-foreground">
                      Live Telemetry &bull; Audio Engine
                    </span>
                  </div>
                  <span className="rounded-full bg-primary/20 px-2 py-0.5 font-code-sm text-[10px] font-medium text-primary border border-primary/40 interactive-badge cursor-default">
                    48kHz HD
                  </span>
                </div>

                <AudioSpectrogramDemo />
              </div>
            </div>
          </div>
        </div>

        {/* Features */}
        <section className="grid grid-cols-1 gap-4 sm:gap-6 sm:grid-cols-3">
          {FEATURES.map(({ key, href, icon: Icon }) => (
            <TiltCard key={key}>
              <Link
                href={href}
                className="group flex h-full flex-col rounded-2xl border border-border bg-card p-6 transition-all duration-300 hover:border-primary/50 hover:shadow-xl hover:shadow-primary/10 hover:-translate-y-1"
              >
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-surface-container-low text-primary transition-all duration-300 group-hover:scale-110 group-hover:bg-primary group-hover:text-white group-hover:border-primary">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mb-2 font-headline-sm text-headline-sm font-bold text-foreground transition-colors duration-200 group-hover:text-primary">
                  {t(`${key}Title` as "feature1Title")}
                </h3>
                <p className="font-body-sm text-body-sm leading-relaxed text-outline">
                  {t(`${key}Body` as "feature1Body")}
                </p>
                <div className="mt-5 flex items-center gap-1.5 font-code-sm text-code-sm text-primary">
                  <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1.5" />
                </div>
              </Link>
            </TiltCard>
          ))}
        </section>

        {/* How it works */}
        <section className="w-full">
          <h2 className="mb-8 text-center font-headline-lg text-headline-lg font-bold text-foreground">
            {t("howItWorksTitle")}
          </h2>
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-3">
            {STEPS.map((step, idx) => (
              <div key={step} className="group flex flex-col items-center text-center p-4 rounded-2xl border border-transparent transition-all duration-300 hover:border-border hover:bg-surface-container-low hover:-translate-y-1">
                <div className="mb-3 flex h-8 w-8 items-center justify-center rounded-full border border-primary font-code-sm text-code-sm font-bold text-primary transition-all duration-300 group-hover:scale-110 group-hover:bg-primary group-hover:text-white group-hover:shadow-lg group-hover:shadow-primary/40">
                  {idx + 1}
                </div>
                <h3 className="mb-1.5 font-headline-sm text-headline-sm font-semibold text-foreground transition-colors duration-200 group-hover:text-primary">
                  {t(`${step}Title` as "step1Title")}
                </h3>
                <p className="max-w-xs font-body-sm text-body-sm text-outline">
                  {t(`${step}Body` as "step1Body")}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Footer */}
        <footer className="flex w-full flex-col items-center justify-between gap-4 rounded-2xl border-t border-surface-variant bg-surface-container-lowest px-4 py-4 sm:px-6 sm:py-5 md:flex-row">
          <p className="text-center font-code-sm text-code-sm text-outline md:text-left">
            {t("footerTagline")}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-6">
            {FOOTER_LINKS.map(({ href, labelKey }) => (
              <Link
                key={href}
                className="font-code-sm text-code-sm text-outline transition-colors hover:text-on-surface"
                href={href}
              >
                {tc(labelKey)}
              </Link>
            ))}
          </div>
        </footer>
      </div>
    </div>
  );
}
