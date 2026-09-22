"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppHeader } from "@/components/app-header";
import { StudioNavbar } from "@/components/studio-navbar";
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
import { useAuthBootstrap } from "@/hooks/use-auth-bootstrap";
import { useJobStatus } from "@/hooks/use-job-status";
import { api, ApiError, type AudioItem, type JobItem } from "@/lib/api";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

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
  const [isDragging, setIsDragging] = useState(false);
  const [result, setResult] = useState<{ audio: AudioItem; job: JobItem } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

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

  const activeModelId =
    modelId ??
    user?.defaultModelId ??
    modelsQuery.data?.find((m) => m.isDefault)?.id ??
    modelsQuery.data?.[0]?.id ??
    "";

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
        modelId: activeModelId || undefined,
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

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
    if (result) return;
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile && droppedFile.type.startsWith("audio/")) {
      setFile(droppedFile);
      setUploadError(null);
    } else {
      setUploadError("Please drop a valid audio file (.wav, .mp3, .m4a, .webm, .flac)");
    }
  }

  if (isLoading || !accessToken) {
    return (
      <main className="flex flex-1 items-center justify-center p-4">
        <p className="text-muted-foreground">{tc("loading")}</p>
      </main>
    );
  }

  return (
    <div className="dark min-h-screen bg-[#050303] px-3 pt-3 pb-8 text-on-surface selection:bg-primary-container selection:text-white md:px-6">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-6">
        <AppHeader user={user} />
        <StudioNavbar />

        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6">
          {/* Header */}
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">{t("title")}</h1>
              <p className="text-xs sm:text-sm text-zinc-400">{t("subtitle")}</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium border border-white/[0.08] bg-white/[0.04]">
                <span
                  className={`h-2 w-2 rounded-full ${
                    liveJob?.status === "done"
                      ? "bg-emerald-500"
                      : liveJob?.status === "processing"
                      ? "bg-primary animate-pulse"
                      : liveJob?.status === "failed"
                      ? "bg-rose-500"
                      : "bg-zinc-500"
                  }`}
                />
                <span className="text-zinc-300">
                  {liveJob?.status === "done"
                    ? t("enhancedStatus")
                    : liveJob?.status === "processing"
                    ? t("processingStatus")
                    : liveJob?.status === "failed"
                    ? tStatus("failed")
                    : t("readyStatus")}
                </span>
              </span>
            </div>
          </div>

          {/* Main Studio Container */}
          <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0c0808]/90 backdrop-blur-xl shadow-2xl">
            {/* Top Minimal Status Header */}
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-white/[0.06] px-5 bg-white/[0.02]">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-zinc-300">
                  {file ? file.name : mode === "record" ? "Voice Recording" : "Speech Studio"}
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-400">
                <span className="text-[11px] font-mono text-zinc-500">
                  {modelsQuery.data?.find((m) => m.id === activeModelId)?.label ?? "AI Neural Engine"}
                </span>
              </div>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="grid grid-cols-1 divide-y divide-white/[0.06] lg:grid-cols-2 lg:divide-x lg:divide-y-0">
                {/* Left Column: Input Controls */}
                <div className="flex flex-col gap-5 p-6 justify-between">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                        {t("inputPanel")}
                      </span>

                      {/* Mode Toggle Switch */}
                      <div className="flex rounded-xl bg-white/[0.04] p-1 border border-white/[0.06]">
                        <button
                          type="button"
                          disabled={Boolean(result)}
                          onClick={() => handleModeChange("upload")}
                          className={`rounded-lg px-3 py-1 text-xs font-medium transition-all ${
                            mode === "upload"
                              ? "bg-primary text-white shadow-sm"
                              : "text-zinc-400 hover:text-white"
                          }`}
                        >
                          📁 {t("modeUpload")}
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(result)}
                          onClick={() => handleModeChange("record")}
                          className={`rounded-lg px-3 py-1 text-xs font-medium transition-all ${
                            mode === "record"
                              ? "bg-primary text-white shadow-sm"
                              : "text-zinc-400 hover:text-white"
                          }`}
                        >
                          🎙️ {t("modeRecord")}
                        </button>
                      </div>
                    </div>

                    {uploadError && (
                      <Alert variant="destructive">
                        <AlertDescription>{uploadError}</AlertDescription>
                      </Alert>
                    )}

                    {/* Mode = Upload: Drag & Drop Zone */}
                    {mode === "upload" && (
                      <div>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="audio/*"
                          className="hidden"
                          disabled={Boolean(result)}
                          onChange={(e) => {
                            const picked = e.target.files?.[0];
                            if (picked) {
                              setFile(picked);
                              setUploadError(null);
                            }
                          }}
                        />

                        {!file ? (
                          <div
                            onDragOver={(e) => {
                              e.preventDefault();
                              setIsDragging(true);
                            }}
                            onDragLeave={() => setIsDragging(false)}
                            onDrop={handleDrop}
                            onClick={() => fileInputRef.current?.click()}
                            className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-7 text-center cursor-pointer transition-all ${
                              isDragging
                                ? "border-primary bg-primary/10 shadow-lg"
                                : "border-white/[0.1] bg-white/[0.02] hover:border-white/[0.2] hover:bg-white/[0.04]"
                            }`}
                          >
                            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/[0.04] text-xl mb-2.5 border border-white/[0.08]">
                              ☁️
                            </div>
                            <p className="text-xs sm:text-sm font-semibold text-white">
                              Drop your audio file here
                            </p>
                            <p className="text-[11px] text-zinc-400 mt-0.5">
                              or click to browse from device (WAV, MP3, M4A, FLAC)
                            </p>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between rounded-2xl border border-white/[0.1] bg-white/[0.04] p-3.5">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/20 text-primary text-lg border border-primary/30">
                                🎵
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs sm:text-sm font-semibold text-white truncate">
                                  {file.name}
                                </p>
                                <p className="text-[11px] text-zinc-400">
                                  {formatFileSize(file.size)}
                                </p>
                              </div>
                            </div>

                            {!result && (
                              <button
                                type="button"
                                onClick={() => setFile(null)}
                                className="rounded-lg p-1.5 text-xs text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors ml-2"
                                title="Remove file"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Mode = Record */}
                    {mode === "record" && <AudioRecorder onRecordingComplete={setFile} />}

                    {/* Model Selector & Strength Slider in compact rows */}
                    <div className="space-y-3 pt-1">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold text-zinc-300">{t("model")}</Label>
                        {modelsQuery.isLoading ? (
                          <Skeleton className="h-10 w-full rounded-xl bg-white/[0.04]" />
                        ) : (
                          <Select
                            items={modelItems}
                            value={activeModelId}
                            onValueChange={(value) => setModelId(value || undefined)}
                            disabled={Boolean(result)}
                          >
                            <SelectTrigger className="w-full h-10 rounded-xl border-white/10 bg-black/40 text-xs text-white">
                              <SelectValue placeholder="Select model" />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl border-white/10 bg-[#141010] text-xs">
                              {modelsQuery.data?.map((m) => (
                                <SelectItem key={m.id} value={m.id} className="text-xs py-2 px-3">
                                  <div className="flex items-center justify-between w-full gap-2">
                                    <span>{m.label}</span>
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

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <Label htmlFor="strength" className="font-semibold text-zinc-300">
                            {t("strength")}
                          </Label>
                          <span className="rounded-md bg-primary/20 px-2 py-0.5 font-mono text-xs font-bold text-primary">
                            {strength}%
                          </span>
                        </div>

                        <input
                          id="strength"
                          type="range"
                          min={0}
                          max={100}
                          value={strength}
                          disabled={Boolean(result)}
                          onChange={(event) => setStrength(Number(event.target.value))}
                          className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-white/[0.1] accent-primary"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Submit CTA */}
                  {!result && (
                    <Button
                      type="submit"
                      disabled={!file || isUploading}
                      className="w-full h-11 rounded-xl text-xs font-semibold gap-2 shadow-lg mt-2"
                    >
                      {isUploading ? (
                        <>
                          <span className="h-4 w-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                          <span>Uploading & Processing...</span>
                        </>
                      ) : (
                        <>
                          <span>⚡</span>
                          <span>{t("enhanceButton")}</span>
                        </>
                      )}
                    </Button>
                  )}
                </div>

                {/* Right Column: Comparison & Results Panel */}
                <div className="flex flex-col gap-5 p-6 bg-white/[0.01]">
                  <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    {t("outputPanel")}
                  </span>

                  {!result || !liveJob ? (
                    <div className="flex flex-1 flex-col items-center justify-center py-16 text-center">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/[0.04] text-xl mb-3 border border-white/[0.08]">
                        🎧
                      </div>
                      <p className="text-sm font-semibold text-white">{t("awaitingInput")}</p>
                      <p className="text-xs text-zinc-400 mt-1 max-w-xs">
                        Enhance any audio recording to compare the original and noise-suppressed speech side-by-side.
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-1 flex-col gap-5">
                      {/* Processing Status & Progress */}
                      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 space-y-3">
                        <div className="flex items-center justify-between text-xs">
                          <JobStatusBadge status={liveJob.status} />
                          {liveJob.rtf !== null && (
                            <span className="font-mono text-[11px] text-zinc-400">
                              {t("rtf")}: <strong className="text-white">{liveJob.rtf.toFixed(3)}</strong>
                            </span>
                          )}
                        </div>

                        <Progress
                          value={
                            liveJob.status === "done" ? 100 : liveJob.status === "processing" ? 65 : 25
                          }
                          className="h-2 rounded-full bg-white/[0.06]"
                        />

                        {liveJob.status === "failed" && liveJob.error && (
                          <Alert variant="destructive">
                            <AlertDescription>{liveJob.error}</AlertDescription>
                          </Alert>
                        )}
                      </div>

                      {/* Interactive A/B Comparison Player */}
                      <div className="flex-1">
                        <AudioCompare
                          audioId={result.audio.id}
                          accessToken={accessToken}
                          enhancedReady={liveJob.status === "done"}
                        />
                      </div>

                      <Button
                        variant="outline"
                        type="button"
                        onClick={handleReset}
                        className="w-full h-10 rounded-xl border-white/10 hover:bg-white/[0.06] text-xs font-semibold"
                      >
                        {t("uploadAnother")}
                      </Button>
                    </div>
                  )}
                </div>
              </div>

              {/* Bottom Footer Info */}
              {result && liveJob && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] px-6 py-3 text-xs text-zinc-400 bg-white/[0.02]">
                  <span>
                    {t("engine")}:{" "}
                    <span className="text-white font-medium">
                      {modelsQuery.data?.find((m) => m.id === result.job.modelId)?.label ??
                        result.job.modelId}
                    </span>
                  </span>
                  {liveJob.processingMs !== null && (
                    <span>
                      {t("processingMs")}:{" "}
                      <span className="text-white font-medium">{liveJob.processingMs} ms</span>
                    </span>
                  )}
                </div>
              )}
            </form>
          </div>
        </main>
      </div>
    </div>
  );
}
