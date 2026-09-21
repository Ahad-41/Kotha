"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { AppHeader } from "@/components/app-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { TerminalPanel, type TerminalPanelStatusTone } from "@/components/ui/terminal-panel";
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
  const [strength, setStrength] = useState(100);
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
      await liveSession.start(selectedModel, strength);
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

  const selectedModelLabel =
    modelsQuery.data?.find((m) => m.id === modelId)?.label ??
    modelsQuery.data?.find((m) => m.isDefault)?.label ??
    "stream";
  const terminalPath = `live/${selectedModelLabel.toLowerCase().replace(/\s+/g, "-")}`;
  let statusLabel = t("statusIdle");
  let statusTone: TerminalPanelStatusTone = "idle";
  if (liveSession.status === "connecting") {
    statusLabel = t("statusConnecting");
    statusTone = "active";
  } else if (liveSession.status === "live") {
    statusLabel = t("statusLive");
    statusTone = "active";
  } else if (liveSession.status === "stopped") {
    statusLabel = t("statusStopped");
    statusTone = "success";
  }

  return (
    <div className="dark min-h-screen bg-[#050303] px-4 py-6 text-on-surface selection:bg-primary-container selection:text-white md:px-8">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-8">
        <AppHeader user={user} />

        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6">

      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>

      <TerminalPanel path={terminalPath} statusLabel={statusLabel} statusTone={statusTone}>
        <div className="grid grid-cols-1 divide-y divide-border lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          {/* Left panel: session controls */}
          <div className="flex flex-col gap-4 p-5">
            <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground">{t("model")}</p>

            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-2">
              <Label>{t("model")}</Label>
              {modelsQuery.isLoading ? (
                <Skeleton className="h-9 w-full" />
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
                <Select
                  value={modelId ?? null}
                  onValueChange={(value) => setModelId(value ?? undefined)}
                  disabled={isLive}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={modelsQuery.data?.find((m) => m.isDefault)?.label ?? "..."}>
                      {(value: string | null) =>
                        modelsQuery.data?.find((m) => m.id === value)?.label ??
                        modelsQuery.data?.find((m) => m.isDefault)?.label ??
                        "..."
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {modelsQuery.data
                      ?.filter((model) => model.supportsStreaming)
                      .map((model) => (
                        <SelectItem key={model.id} value={model.id}>
                          {model.label}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="strength">
                {t("strength")}: {strength}
              </Label>
              <Input
                id="strength"
                type="range"
                min={0}
                max={100}
                value={strength}
                disabled={isLive}
                onChange={(event) => setStrength(Number(event.target.value))}
                style={{ accentColor: "var(--primary)" }}
              />
            </div>

            <div className="mt-auto flex gap-2">
              {!isLive ? (
                <Button className="w-full" onClick={handleStart}>
                  {t("start")}
                </Button>
              ) : (
                <>
                  <Button className="flex-1" onClick={() => handleStop(true)}>
                    {t("stopAndSave")}
                  </Button>
                  <Button className="flex-1" variant="outline" onClick={() => handleStop(false)}>
                    {t("stopAndDiscard")}
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* Right panel: live telemetry */}
          <div className="flex flex-col gap-4 p-5">
            <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground">{t("statusLive")}</p>

            {liveSession.warning?.code === "SLOW_SERVER" && (
              <Alert variant="destructive">
                <AlertDescription className="flex items-center justify-between gap-2">
                  <span>{t("warningSlowServer")}</span>
                  <Button size="sm" variant="outline" onClick={() => router.push("/studio")}>
                    {t("switchToStudio")}
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {liveSession.warning?.code === "DROPPED_FRAMES" && (
              <Alert>
                <AlertDescription>{t("warningDroppedFrames")}</AlertDescription>
              </Alert>
            )}

            {savedAudioId && (
              <Alert>
                <AlertDescription className="flex items-center justify-between gap-2">
                  <span>{t("savedRecording")}</span>
                  <Button size="sm" variant="outline" onClick={() => router.push(`/history/${savedAudioId}`)}>
                    {t("viewInHistory")}
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {liveSession.status === "idle" ? (
              <div className="flex flex-1 items-center justify-center py-12 text-sm text-muted-foreground">
                {t("statusIdle")}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between font-mono text-xs text-muted-foreground">
                  <span>
                    {t("latency")}:{" "}
                    <span className="text-foreground">
                      {liveSession.stats ? `${liveSession.stats.latencyMs.toFixed(1)} ms` : "--"}
                    </span>
                  </span>
                  <span>
                    {t("queue")}:{" "}
                    <span className="text-foreground">
                      {liveSession.stats ? `${liveSession.stats.queueMs.toFixed(0)} ms` : "--"}
                    </span>
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>{t("serverLoad")}</span>
                    <span>{loadPercent}%</span>
                  </div>
                  <Progress value={loadPercent} />
                </div>
              </div>
            )}
          </div>
        </div>
      </TerminalPanel>
        </main>
      </div>
    </div>
  );
}
