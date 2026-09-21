"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { AppHeader } from "@/components/app-header";
import { JobStatusBadge } from "@/components/job-status-badge";
import { AudioCompare } from "@/components/studio/audio-compare";
import { AudioRecorder } from "@/components/studio/audio-recorder";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { TerminalPanel, type TerminalPanelStatusTone } from "@/components/ui/terminal-panel";
import { useAuthBootstrap } from "@/hooks/use-auth-bootstrap";
import { useJobStatus } from "@/hooks/use-job-status";
import { api, ApiError, type AudioItem, type JobItem } from "@/lib/api";

export default function StudioPage() {
  const t = useTranslations("studio");
  const tc = useTranslations("common");
  const tStatus = useTranslations("common.status");
  const router = useRouter();
  const { accessToken, user, isLoading } = useAuthBootstrap();

  const [mode, setMode] = useState<"upload" | "record">("upload");
  const [file, setFile] = useState<File | null>(null);
  const [modelId, setModelId] = useState<string | undefined>(undefined);
  const [strength, setStrength] = useState(100);
  const [title, setTitle] = useState("");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [result, setResult] = useState<{ audio: AudioItem; job: JobItem } | null>(null);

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

  const liveJob = useJobStatus(result?.job.id ?? null, accessToken, result?.job ?? null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!file || !accessToken) {
      setUploadError(mode === "record" ? t("recordFirst") : t("selectFileFirst"));
      return;
    }
    setUploadError(null);
    setIsUploading(true);
    try {
      const uploaded = await api.uploadAudio(accessToken, file, {
        modelId,
        strength,
        title: title || undefined,
      });
      setResult(uploaded);
    } catch (err) {
      setUploadError(err instanceof ApiError ? err.message : tc("loadError"));
    } finally {
      setIsUploading(false);
    }
  }

  function handleReset() {
    setResult(null);
    setFile(null);
    setTitle("");
    setUploadError(null);
  }

  function handleModeChange(nextMode: "upload" | "record") {
    setMode(nextMode);
    setFile(null);
    setUploadError(null);
  }

  if (isLoading || !accessToken) {
    return (
      <main className="flex flex-1 items-center justify-center p-4">
        <p className="text-muted-foreground">{tc("loading")}</p>
      </main>
    );
  }

  const terminalPath = `studio/${file ? file.name : mode === "record" ? "recording.wav" : "no-file-selected"}`;
  let statusLabel = t("readyStatus");
  let statusTone: TerminalPanelStatusTone = "idle";
  if (result && liveJob) {
    if (liveJob.status === "done") {
      statusLabel = t("enhancedStatus");
      statusTone = "success";
    } else if (liveJob.status === "failed") {
      statusLabel = tStatus("failed");
      statusTone = "error";
    } else {
      statusLabel = t("processingStatus");
      statusTone = "active";
    }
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
        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 divide-y divide-border lg:grid-cols-2 lg:divide-x lg:divide-y-0">
            {/* Left panel: input specification */}
            <div className="flex flex-col gap-4 p-5">
              <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
                {t("inputPanel")}
              </p>

              {uploadError && (
                <Alert variant="destructive">
                  <AlertDescription>{uploadError}</AlertDescription>
                </Alert>
              )}

              <div className="flex gap-2">
                <Button
                  type="button"
                  variant={mode === "upload" ? "default" : "outline"}
                  size="sm"
                  disabled={Boolean(result)}
                  onClick={() => handleModeChange("upload")}
                >
                  {t("modeUpload")}
                </Button>
                <Button
                  type="button"
                  variant={mode === "record" ? "default" : "outline"}
                  size="sm"
                  disabled={Boolean(result)}
                  onClick={() => handleModeChange("record")}
                >
                  {t("modeRecord")}
                </Button>
              </div>

              {mode === "upload" ? (
                <div className="space-y-2">
                  <Label htmlFor="file">{t("chooseFile")}</Label>
                  <Input
                    id="file"
                    type="file"
                    accept="audio/*"
                    required={mode === "upload"}
                    disabled={Boolean(result)}
                    onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                  />
                </div>
              ) : (
                <AudioRecorder onRecordingComplete={setFile} />
              )}

              <div className="space-y-2">
                <Label>{t("model")}</Label>
                {modelsQuery.isLoading ? (
                  <Skeleton className="h-9 w-full" />
                ) : modelsQuery.isError ? (
                  <Alert variant="destructive">
                    <AlertDescription className="flex items-center justify-between gap-3">
                      <span>{tc("loadError")}</span>
                      <Button variant="outline" size="sm" type="button" onClick={() => modelsQuery.refetch()}>
                        {tc("retry")}
                      </Button>
                    </AlertDescription>
                  </Alert>
                ) : (
                  <Select
                    value={modelId ?? null}
                    onValueChange={(value) => setModelId(value ?? undefined)}
                    disabled={Boolean(result)}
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
                      {modelsQuery.data?.map((model) => (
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
                  disabled={Boolean(result)}
                  onChange={(event) => setStrength(Number(event.target.value))}
                  style={{ accentColor: "var(--primary)" }}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="title">{t("titleLabel")}</Label>
                <Input
                  id="title"
                  value={title}
                  disabled={Boolean(result)}
                  onChange={(event) => setTitle(event.target.value)}
                />
              </div>

              {!result && (
                <Button type="submit" className="mt-auto w-full" disabled={isUploading}>
                  {t("enhanceButton")}
                </Button>
              )}
            </div>

            {/* Right panel: output / A-B comparison */}
            <div className="flex flex-col gap-4 p-5">
              <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
                {t("outputPanel")}
              </p>

              {!result || !liveJob ? (
                <div className="flex flex-1 items-center justify-center py-12 text-sm text-muted-foreground">
                  {t("awaitingInput")}
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <JobStatusBadge status={liveJob.status} />
                      {liveJob.rtf !== null && (
                        <span className="font-mono text-xs text-muted-foreground">
                          {t("rtf")}: {liveJob.rtf.toFixed(3)}
                        </span>
                      )}
                    </div>
                    <Progress value={liveJob.status === "done" ? 100 : liveJob.status === "processing" ? 60 : 20} />
                    {liveJob.status === "failed" && liveJob.error && (
                      <Alert variant="destructive">
                        <AlertDescription>{liveJob.error}</AlertDescription>
                      </Alert>
                    )}
                  </div>

                  <AudioCompare
                    audioId={result.audio.id}
                    accessToken={accessToken}
                    enhancedReady={liveJob.status === "done"}
                  />

                  <Button variant="outline" onClick={handleReset} className="w-full">
                    {t("uploadAnother")}
                  </Button>
                </>
              )}
            </div>
          </div>

          {result && liveJob && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3 font-mono text-xs text-muted-foreground">
              <span>
                {t("engine")}:{" "}
                <span className="text-foreground">
                  {modelsQuery.data?.find((m) => m.id === result.job.modelId)?.label ?? result.job.modelId}
                </span>
              </span>
              {liveJob.processingMs !== null && (
                <span>
                  {t("processingMs")}: <span className="text-foreground">{liveJob.processingMs} ms</span>
                </span>
              )}
            </div>
          )}
        </form>
      </TerminalPanel>
        </main>
      </div>
    </div>
  );
}
