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
    <div className="dark min-h-screen bg-[#050303] px-4 py-6 text-on-surface selection:bg-primary-container selection:text-white md:px-8">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-16">
        <AppHeader user={user} />

        {/* Hero */}
        <div className="hero-radial-bg relative flex w-full flex-col overflow-hidden rounded-[32px] border border-[#262626] px-6 pt-16 pb-14 shadow-2xl md:px-12">
          <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
            <span className="mb-6 rounded-full border border-[#262626] bg-[#1A0508]/60 px-3 py-1 font-code-sm text-code-sm text-outline-variant">
              {t("eyebrow")}
            </span>

            <h1 className="mb-5 font-headline-xl text-[40px] font-bold leading-[1.05] tracking-[-0.03em] text-white sm:text-[52px] md:text-[64px]">
              {t("heroTitle")}
            </h1>

            <p className="mb-9 max-w-xl font-body-lg text-body-lg text-outline">
              {t("heroSubtitle")}
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link
                href={primaryHref}
                className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 font-label-md text-label-md font-semibold text-black shadow-sm transition-colors hover:bg-neutral-200"
              >
                <span>{primaryLabel}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href={secondaryHref}
                className="inline-flex items-center gap-2 rounded-full border border-[#262626] px-6 py-3 font-label-md text-label-md text-white transition-colors hover:border-primary-container"
              >
                <span>{secondaryLabel}</span>
              </Link>
            </div>
          </div>

          {/* Real, interactive before/after audio demo */}
          <div className="mx-auto mt-14 w-full max-w-xl overflow-hidden rounded-2xl border border-[#1F1F24] shadow-xl">
            <AudioSpectrogramDemo />
          </div>
        </div>

        {/* Features */}
        <section className="grid grid-cols-1 gap-6 sm:grid-cols-3">
          {FEATURES.map(({ key, href, icon: Icon }) => (
            <TiltCard key={key}>
              <Link
                href={href}
                className="group flex h-full flex-col rounded-2xl border border-[#1F1F24] bg-[#0D0B0C] p-6 transition-colors hover:border-primary-container"
              >
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg border border-[#262626] bg-[#141113] text-primary">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mb-2 font-headline-sm text-headline-sm font-bold text-white">
                  {t(`${key}Title` as "feature1Title")}
                </h3>
                <p className="font-body-sm text-body-sm leading-relaxed text-outline">
                  {t(`${key}Body` as "feature1Body")}
                </p>
                <div className="mt-5 flex items-center gap-1.5 font-code-sm text-code-sm text-primary">
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                </div>
              </Link>
            </TiltCard>
          ))}
        </section>

        {/* How it works */}
        <section className="w-full">
          <h2 className="mb-8 text-center font-headline-lg text-headline-lg font-bold text-white">
            {t("howItWorksTitle")}
          </h2>
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-3">
            {STEPS.map((step, idx) => (
              <div key={step} className="flex flex-col items-center text-center">
                <div className="mb-3 flex h-8 w-8 items-center justify-center rounded-full border border-primary-container font-code-sm text-code-sm font-bold text-primary">
                  {idx + 1}
                </div>
                <h3 className="mb-1.5 font-headline-sm text-headline-sm font-semibold text-white">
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
        <footer className="flex w-full flex-col items-center justify-between gap-4 rounded-2xl border-t border-surface-variant bg-surface-container-lowest px-6 py-5 md:flex-row">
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
