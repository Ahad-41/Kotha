"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, type TranscriptResponse, type TranscriptSegment } from "@/lib/api";

interface TranscriptViewerProps {
  audioId: string;
  accessToken: string;
}

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function TranscriptViewer({ audioId, accessToken }: TranscriptViewerProps) {
  const queryClient = useQueryClient();
  const [selectedLanguage, setSelectedLanguage] = useState<string>("auto");
  const [isTranscribing, setIsTranscribing] = useState<boolean>(false);

  const transcriptQuery = useQuery({
    queryKey: ["transcript", audioId, accessToken],
    queryFn: () => api.getTranscript(accessToken, audioId),
    retry: false,
    enabled: Boolean(audioId && accessToken),
  });

  const transcribeMutation = useMutation({
    mutationFn: () =>
      api.transcribeAudio(accessToken, audioId, {
        language: selectedLanguage === "auto" ? undefined : selectedLanguage,
        useEnhanced: true,
      }),
    onSuccess: () => {
      setIsTranscribing(true);
      // Poll until transcript appears
      const interval = setInterval(async () => {
        try {
          const res = await api.getTranscript(accessToken, audioId);
          if (res && res.text) {
            clearInterval(interval);
            setIsTranscribing(false);
            queryClient.invalidateQueries({ queryKey: ["transcript", audioId, accessToken] });
          }
        } catch {
          // still processing
        }
      }, 2000);
      setTimeout(() => clearInterval(interval), 60000);
    },
  });

  const summarizeMutation = useMutation({
    mutationFn: () => api.summarizeTranscript(accessToken, audioId),
    onSuccess: (data) => {
      queryClient.setQueryData(["transcript", audioId, accessToken], (old: TranscriptResponse | undefined) =>
        old ? { ...old, summary: data.summary } : old,
      );
    },
  });

  function handleSeekTo(seconds: number) {
    const audioEl =
      (document.getElementById("enhanced-audio-player") as HTMLAudioElement) ||
      document.querySelector("audio");
    if (audioEl) {
      audioEl.currentTime = seconds;
      audioEl.play().catch(() => {});
    }
  }

  const transcript = transcriptQuery.data;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-sm font-semibold">Speech-to-Text Transcription</CardTitle>
            {!transcript && (
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto">
                <Select
                  value={selectedLanguage}
                  onValueChange={(val) => {
                    if (val) setSelectedLanguage(val);
                  }}
                  disabled={transcribeMutation.isPending || isTranscribing}
                >
                  <SelectTrigger className="h-8 w-full sm:w-36 rounded-xl border border-border bg-surface-container text-xs text-foreground">
                    <SelectValue placeholder="Auto Detect" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border border-border bg-popover text-popover-foreground text-xs">
                    <SelectItem value="auto" className="text-xs hover:bg-surface-container">Auto Detect</SelectItem>
                    <SelectItem value="bn" className="text-xs hover:bg-surface-container">Bangla (বাংলা)</SelectItem>
                    <SelectItem value="en" className="text-xs hover:bg-surface-container">English</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  size="sm"
                  onClick={() => transcribeMutation.mutate()}
                  disabled={transcribeMutation.isPending || isTranscribing}
                  className="w-full sm:w-auto text-xs"
                >
                  {isTranscribing || transcribeMutation.isPending
                    ? "Transcribing..."
                    : "Transcribe Speech"}
                </Button>
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3 pt-1">
          {isTranscribing && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground animate-pulse py-2">
              <span className="h-2 w-2 rounded-full bg-primary animate-ping" />
              Transcribing audio with Whisper AI model...
            </div>
          )}

          {!transcript && !isTranscribing && (
            <p className="text-xs text-muted-foreground">
              No transcript available yet. Click &quot;Transcribe Speech&quot; to generate text with timestamps.
            </p>
          )}

          {transcript && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-muted-foreground border-b pb-2">
                <span>
                  Language: <strong className="uppercase">{transcript.language}</strong>
                </span>
                <span className="text-[11px]">Click timestamp to seek audio</span>
              </div>

              {/* Segments view */}
              <div className="max-h-60 overflow-y-auto space-y-2 pr-1 text-xs">
                {transcript.segments && transcript.segments.length > 0 ? (
                  transcript.segments.map((seg: TranscriptSegment, idx: number) => (
                    <div
                      key={idx}
                      className="group flex items-start gap-2 rounded-md p-1.5 hover:bg-muted/60 transition-colors"
                    >
                      <button
                        onClick={() => handleSeekTo(seg.start)}
                        className="flex-shrink-0 font-mono text-[10px] text-primary bg-primary/10 rounded px-1.5 py-0.5 hover:bg-primary hover:text-primary-foreground transition-colors"
                        title="Click to seek"
                      >
                        {formatTime(seg.start)}
                      </button>
                      <p className="flex-1 leading-relaxed text-foreground">{seg.text}</p>
                    </div>
                  ))
                ) : (
                  <p className="text-xs">{transcript.text}</p>
                )}
              </div>

              {/* Summary Action */}
              <div className="pt-2 border-t flex justify-end">
                {!transcript.summary && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => summarizeMutation.mutate()}
                    disabled={summarizeMutation.isPending}
                  >
                    {summarizeMutation.isPending ? "Generating Summary..." : "✨ Generate AI Summary"}
                  </Button>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* AI Summary Card */}
      {transcript?.summary && (
        <Card className="border-primary/30 bg-primary/5 overflow-hidden">
          <CardHeader className="pb-2 bg-primary/10">
            <CardTitle className="text-xs font-semibold text-primary flex items-center gap-1.5">
              <span>✨ AI Summary & Action Items</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-3 text-xs leading-relaxed whitespace-pre-line text-foreground">
            {transcript.summary}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
