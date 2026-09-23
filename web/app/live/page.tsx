"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppHeader } from "@/components/app-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthBootstrap } from "@/hooks/use-auth-bootstrap";
import { useLiveAudio } from "@/hooks/use-live-audio";
import { useLiveSession } from "@/hooks/use-live-session";
import { api } from "@/lib/api";

export default function LivePage() {
  const t = useTranslations("live");
  const tc = useTranslations("common");
  const router = useRouter();
  const { accessToken, user, isLoading } = useAuthBootstrap();

  const [modelId, setModelId] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [savedAudioId, setSavedAudioId] = useState<string | null>(null);
  const stoppingRef = useRef(false);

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

  const streamingModels = useMemo(
    () => modelsQuery.data?.filter((m) => m.supportsStreaming) ?? [],
    [modelsQuery.data],
  );

  const modelItems = useMemo(() => {
    const map: Record<string, string> = {};
    streamingModels.forEach((m) => {
      map[m.id] = m.label;
    });
    return map;
  }, [streamingModels]);

  const activeModelId =
    modelId ??
    user?.defaultModelId ??
    streamingModels.find((m) => m.isDefault)?.id ??
    streamingModels[0]?.id ??
    "";

  const sendFrameRef = useRef<(frame: ArrayBuffer) => void>(() => {});
  const playFrameRef = useRef<(frame: ArrayBuffer) => void>(() => {});

  const liveAudio = useLiveAudio({ onFrame: (frame) => sendFrameRef.current(frame) });
  const liveSession = useLiveSession({
    accessToken,
    onAudioFrame: (frame) => playFrameRef.current(frame),
  });
  useEffect(() => {
    sendFrameRef.current = liveSession.sendFrame;
  }, [liveSession.sendFrame]);
  useEffect(() => {
    playFrameRef.current = liveAudio.playFrame;
  }, [liveAudio.playFrame]);

  // FR-LIVE-6: on a sustained slow-server warning, stop everything so the
  // user isn't left sending audio into a dead session.
  useEffect(() => {
    if (liveSession.warning?.code === "SLOW_SERVER" && liveSession.status === "live") {
      liveAudio.stop();
      void liveSession.stop(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to a new warning arriving
  }, [liveSession.warning]);

  useEffect(() => {
    return () => {
      liveAudio.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cleanup only, on unmount
  }, []);

  async function handleStart() {
    setError(null);
    setSavedAudioId(null);
    const selectedModel = modelId ?? modelsQuery.data?.find((m) => m.isDefault)?.id;
    if (!selectedModel) return;

    try {
      await liveAudio.start();
      await liveSession.start(selectedModel, 100);
    } catch {
      liveAudio.stop();
      setError(t("micError"));
    }
  }

  async function handleStop(save: boolean) {
    if (stoppingRef.current) return;
    stoppingRef.current = true;
    liveAudio.stop();
    try {
      const result = await liveSession.stop(save);
      setSavedAudioId(result.audioId ?? null);
    } finally {
      stoppingRef.current = false;
    }
  }

  if (isLoading || !accessToken) {
    return (
      <main className="flex flex-1 items-center justify-center p-4">
        <p className="text-muted-foreground">{tc("loading")}</p>
      </main>
    );
  }

  const isLive = liveSession.status === "live" || liveSession.status === "connecting";
  const loadPercent = liveSession.stats ? Math.min(100, Math.round(liveSession.stats.rtf * 100)) : 0;

  let statusLabel = t("statusIdle");
  if (liveSession.status === "connecting") {
    statusLabel = t("statusConnecting");
  } else if (liveSession.status === "live") {
    statusLabel = t("statusLive");
  } else if (liveSession.status === "stopped") {
    statusLabel = t("statusStopped");
  }

  return (
    <div className="min-h-screen bg-background px-3 pt-3 pb-8 text-on-surface selection:bg-primary-container selection:text-white md:px-6 transition-colors duration-300">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-6">
        <AppHeader user={user} />

        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6">
          {/* Header */}
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">{t("title")}</h1>
              <p className="text-xs sm:text-sm text-muted-foreground">{t("subtitle")}</p>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium border ${
                  isLive
                    ? "bg-rose-500/10 text-rose-400 border-rose-500/30 ring-1 ring-rose-500/20"
                    : liveSession.status === "connecting"
                    ? "bg-amber-500/10 text-amber-400 border-amber-500/30"
                    : "bg-surface-container text-muted-foreground border-border"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    isLive
                      ? "bg-rose-500 animate-ping"
                      : liveSession.status === "connecting"
                      ? "bg-amber-400 animate-pulse"
                      : "bg-zinc-500"
                  }`}
                />
                <span>{statusLabel}</span>
              </span>
            </div>
          </div>

          {/* Minimalist Live Session Console */}
          <div className="overflow-hidden rounded-2xl border border-border bg-card/90 dark:bg-[#0c0808]/90 backdrop-blur-xl shadow-2xl">
            {/* Top Bar */}
            <div className="flex h-12 items-center justify-between border-b border-border px-3.5 sm:px-5 bg-surface-container-low">
              <div className="flex items-center gap-2.5">
                <span className="text-xs font-semibold text-foreground">Live Voice Stream</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                  WebSocket
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                {liveSession.stats && isLive && (
                  <span className="font-mono text-[11px] text-emerald-400 flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    {liveSession.stats.latencyMs.toFixed(0)} ms latency
                  </span>
                )}
              </div>
            </div>

            {/* Error / Warning Alerts */}
            {error && (
              <div className="p-5 pb-0">
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              </div>
            )}
            {liveSession.warning?.code === "SLOW_SERVER" && (
              <div className="p-3.5 sm:p-5 pb-0">
                <Alert variant="destructive">
                  <AlertDescription className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <span>{t("warningSlowServer")}</span>
                    <Button size="sm" variant="outline" onClick={() => router.push("/studio")}>
                      {t("switchToStudio")}
                    </Button>
                  </AlertDescription>
                </Alert>
              </div>
            )}
            {savedAudioId && (
              <div className="p-3.5 sm:p-5 pb-0">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3 text-xs text-emerald-300">
                  <div className="flex items-center gap-2">
                    <span>✅</span>
                    <span>{t("savedRecording")}</span>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => router.push(`/history/${savedAudioId}`)}
                    className="h-7 text-xs border-emerald-500/30 hover:bg-emerald-500/20"
                  >
                    {t("viewInHistory")} →
                  </Button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-border">
              {/* Left Column: Stream Control */}
              <div className="p-4 sm:p-6 flex flex-col gap-4 sm:gap-6 justify-between">
                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-foreground">{t("model")}</Label>
                      <div className="flex items-center gap-1.5">
                        <span className="flex h-1.5 w-1.5 relative">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                          <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500" />
                        </span>
                        <span className="text-[10px] text-muted-foreground font-mono">Real-time streaming</span>
                      </div>
                    </div>
                    {modelsQuery.isLoading ? (
                      <Skeleton className="h-10 w-full rounded-xl bg-surface-container" />
                    ) : (
                      <Select
                        items={modelItems}
                        value={activeModelId}
                        onValueChange={(val) => {
                          if (val) setModelId(val);
                        }}
                        disabled={isLive}
                      >
                        <SelectTrigger className="w-full h-10 rounded-xl border border-border bg-surface-container text-xs text-foreground">
                          <SelectValue placeholder="Select model" />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl border border-border bg-popover text-popover-foreground text-xs">
                          {streamingModels.map((m) => (
                            <SelectItem key={m.id} value={m.id} className="py-2 px-3 text-xs hover:bg-surface-container">
                              <div className="flex items-center justify-between w-full gap-3">
                                <span className="text-foreground">{m.label}</span>
                                {m.isDefault && (
                                  <span className="text-[10px] text-primary font-mono font-semibold">
                                    Recommended
                                  </span>
                                )}
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </div>

                {/* Primary Action Buttons */}
                <div className="pt-2">
                  {!isLive ? (
                    <Button
                      onClick={handleStart}
                      className="w-full h-12 rounded-xl text-xs font-semibold gap-2.5 shadow-xl bg-primary hover:bg-primary/90 text-white"
                    >
                      <span className="text-base">🎙️</span>
                      <span>{t("start")}</span>
                    </Button>
                  ) : (
                    <div className="flex flex-col sm:flex-row gap-2 sm:gap-2.5">
                      <Button
                        onClick={() => handleStop(true)}
                        className="flex-1 h-11 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg"
                      >
                        💾 {t("stopAndSave")}
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => handleStop(false)}
                        className="h-11 rounded-xl text-xs font-semibold border-border bg-surface-container hover:bg-surface-container-high text-muted-foreground hover:text-foreground"
                      >
                        ✕ {t("stopAndDiscard")}
                      </Button>
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: Minimal Visualizer / Live Telemetry */}
              <div className="p-4 sm:p-6 flex flex-col justify-center items-center text-center bg-surface-container-low/50">
                {!isLive ? (
                  <div className="flex flex-col items-center justify-center py-8">
                    <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-surface-container border border-border text-3xl mb-3.5">
                      🎙️
                    </div>
                    <p className="text-sm font-semibold text-foreground">Microphone Standby</p>
                    <p className="text-xs text-muted-foreground mt-1 max-w-xs">
                      Press Start to stream your microphone audio with real-time neural background removal.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-6 w-full space-y-4">
                    {/* Pulsing Audio Sphere & Spectrum */}
                    <div className="relative flex items-center justify-center my-1">
                      <span className="absolute h-20 w-20 rounded-full bg-rose-500/20 animate-ping opacity-75" />
                      <span className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-600 text-white text-2xl shadow-xl shadow-rose-600/30">
                        🎙️
                      </span>
                    </div>

                    <div className="flex items-center justify-center gap-1.5 h-6">
                      <span className="w-1 bg-rose-500 rounded-full sound-bar-1" />
                      <span className="w-1 bg-rose-400 rounded-full sound-bar-2" />
                      <span className="w-1 bg-rose-500 rounded-full sound-bar-3" />
                      <span className="w-1 bg-rose-400 rounded-full sound-bar-4" />
                      <span className="w-1 bg-rose-500 rounded-full sound-bar-2" />
                    </div>

                    <div className="space-y-0.5">
                      <p className="text-sm font-bold text-foreground tracking-wide">Live Stream Active</p>
                      <p className="text-xs text-emerald-400 font-mono">Low-latency filter active</p>
                    </div>

                    {/* Compact Telemetry Strip */}
                    <div className="grid grid-cols-2 gap-3 w-full max-w-xs text-left pt-2">
                      <div className="hover-card-lift rounded-xl border border-border bg-surface-container p-3 cursor-default">
                        <span className="text-[10px] uppercase font-semibold text-muted-foreground block">Latency</span>
                        <span className="text-sm font-bold font-mono text-foreground">
                          {liveSession.stats ? `${liveSession.stats.latencyMs.toFixed(1)} ms` : "--"}
                        </span>
                      </div>
                      <div className="hover-card-lift rounded-xl border border-border bg-surface-container p-3 cursor-default">
                        <span className="text-[10px] uppercase font-semibold text-muted-foreground block">Load</span>
                        <span className="text-sm font-bold font-mono text-foreground">{loadPercent}%</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
