"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

interface AudioRecorderProps {
  onRecordingComplete: (file: File) => void;
}

const PREFERRED_MIME_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  return PREFERRED_MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
}

function formatElapsed(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function AudioRecorder({ onRecordingComplete }: AudioRecorderProps) {
  const t = useTranslations("studio");
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cleanup only
  }, []);

  async function startRecording() {
    setError(null);
    setPreviewUrl(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickMimeType();
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        const blobType = mimeType ?? "audio/webm";
        const blob = new Blob(chunksRef.current, { type: blobType });
        const extension = blobType.includes("mp4") ? "m4a" : "webm";
        const file = new File([blob], `recording.${extension}`, { type: blobType });
        setPreviewUrl(URL.createObjectURL(blob));
        onRecordingComplete(file);
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      };

      recorder.start();
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
      setElapsedSec(0);
      timerRef.current = setInterval(() => setElapsedSec((seconds) => seconds + 1), 1000);
    } catch {
      setError(t("micError"));
    }
  }

  function stopRecording() {
    mediaRecorderRef.current?.stop();
    setIsRecording(false);
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  return (
    <div className="space-y-3">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.02] p-6 text-center transition-all">
        {isRecording ? (
          <div className="space-y-4">
            <div className="relative inline-flex items-center justify-center">
              <span className="absolute h-16 w-16 animate-ping rounded-full bg-rose-500/30" />
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-rose-600 text-white shadow-lg">
                <span className="h-4 w-4 rounded-sm bg-white" />
              </div>
            </div>
            <div>
              <p className="font-mono text-xl font-bold text-white tracking-wider">
                {formatElapsed(elapsedSec)}
              </p>
              <p className="text-xs text-rose-400 mt-1 animate-pulse">Recording live audio...</p>
            </div>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={stopRecording}
              className="rounded-xl px-5 text-xs font-semibold"
            >
              {t("stopRecording")}
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex h-12 w-12 mx-auto items-center justify-center rounded-2xl bg-white/[0.04] text-xl border border-white/[0.08]">
              🎙️
            </div>
            <div>
              <p className="text-xs font-medium text-zinc-300">
                {previewUrl ? "Recording ready to enhance" : "Capture audio from your microphone"}
              </p>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                {previewUrl ? `Recorded duration: ${formatElapsed(elapsedSec)}` : "Click below to begin speaking"}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={startRecording}
              className="rounded-xl border-white/10 bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium"
            >
              {previewUrl ? "Record Again" : t("startRecording")}
            </Button>
          </div>
        )}

        {previewUrl && !isRecording && (
          <div className="w-full mt-4 pt-4 border-t border-white/[0.06]">
            <audio controls src={previewUrl} className="w-full h-9 rounded-lg" />
          </div>
        )}
      </div>
    </div>
  );
}
