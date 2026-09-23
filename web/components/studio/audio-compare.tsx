"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

interface AudioCompareProps {
  audioId: string;
  accessToken: string;
  enhancedReady: boolean;
}

type Track = "original" | "enhanced";

export function AudioCompare({ audioId, accessToken, enhancedReady }: AudioCompareProps) {
  const t = useTranslations("studio");
  const waveformRef = useRef<HTMLDivElement>(null);
  const wavesurferRef = useRef<WaveSurfer | null>(null);
  const loadedUrlRef = useRef<string | null>(null);

  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [enhancedWavUrl, setEnhancedWavUrl] = useState<string | null>(null);
  const [enhancedMp3Url, setEnhancedMp3Url] = useState<string | null>(null);
  const [track, setTrack] = useState<Track>("original");
  const [isPlaying, setIsPlaying] = useState(false);

  // <audio>/<a> elements can't send an Authorization header, so every
  // authenticated file is fetched as a blob and re-exposed as an object URL.
  useEffect(() => {
    let cancelled = false;
    const objectUrls: string[] = [];

    async function load() {
      const originalBlob = await api.fetchAudioBlob(accessToken, api.originalUrl(audioId));
      if (!cancelled && originalBlob) {
        const url = URL.createObjectURL(originalBlob);
        objectUrls.push(url);
        setOriginalUrl(url);
      }

      if (enhancedReady) {
        const [wavBlob, mp3Blob] = await Promise.all([
          api.fetchAudioBlob(accessToken, api.enhancedUrl(audioId, "wav")),
          api.fetchAudioBlob(accessToken, api.enhancedUrl(audioId, "mp3")),
        ]);
        if (!cancelled && wavBlob) {
          const url = URL.createObjectURL(wavBlob);
          objectUrls.push(url);
          setEnhancedWavUrl(url);
        }
        if (!cancelled && mp3Blob) {
          const url = URL.createObjectURL(mp3Blob);
          objectUrls.push(url);
          setEnhancedMp3Url(url);
        }
      }
    }

    load();

    return () => {
      cancelled = true;
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [audioId, accessToken, enhancedReady]);

  // One shared waveform for both tracks — toggling A/B swaps the loaded
  // source rather than mounting a second player.
  useEffect(() => {
    if (!waveformRef.current) return undefined;

    const wavesurfer = WaveSurfer.create({
      container: waveformRef.current,
      height: 64,
      waveColor: "oklch(55% 0.02 30)",
      progressColor: "oklch(55% 0.22 25)",
      cursorColor: "oklch(55% 0.22 25)",
      barWidth: 2,
      barGap: 1,
      barRadius: 2,
      normalize: true,
    });
    wavesurferRef.current = wavesurfer;
    loadedUrlRef.current = null;

    wavesurfer.on("play", () => setIsPlaying(true));
    wavesurfer.on("pause", () => setIsPlaying(false));
    wavesurfer.on("finish", () => setIsPlaying(false));

    return () => {
      wavesurfer.destroy();
      wavesurferRef.current = null;
    };
  }, [audioId]);

  // Switch the loaded source when the active track or a URL changes,
  // preserving playback position/state so the A/B toggle doesn't restart.
  useEffect(() => {
    const wavesurfer = wavesurferRef.current;
    if (!wavesurfer) return;

    const url = track === "original" ? originalUrl : enhancedWavUrl;
    if (!url || url === loadedUrlRef.current) return;

    const wasPlaying = wavesurfer.isPlaying();
    const resumeAt = loadedUrlRef.current ? wavesurfer.getCurrentTime() : 0;
    loadedUrlRef.current = url;

    wavesurfer.load(url).then(() => {
      if (resumeAt > 0) {
        wavesurfer.setTime(resumeAt);
      }
      if (wasPlaying) {
        wavesurfer.play();
      }
    });
  }, [track, originalUrl, enhancedWavUrl]);

  const activeUrl = track === "original" ? originalUrl : enhancedWavUrl;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant={track === "original" ? "default" : "outline"}
          size="sm"
          onClick={() => setTrack("original")}
          disabled={!originalUrl}
        >
          {t("original")}
        </Button>
        <Button
          type="button"
          variant={track === "enhanced" ? "default" : "outline"}
          size="sm"
          onClick={() => setTrack("enhanced")}
          disabled={!enhancedWavUrl}
        >
          {t("enhanced")}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => wavesurferRef.current?.playPause()}
          disabled={!activeUrl}
          className="ml-auto"
        >
          {isPlaying ? t("pause") : t("play")}
        </Button>
      </div>

      <div ref={waveformRef} className="w-full overflow-hidden" />
      {!originalUrl && !enhancedWavUrl && (
        <p className="text-sm text-muted-foreground">{t("notReady")}</p>
      )}

      {enhancedWavUrl && (
        <div className="flex flex-wrap gap-2 pt-1">
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={
              <a href={enhancedWavUrl} download={`${audioId}-enhanced.wav`}>
                {t("downloadWav")}
              </a>
            }
          />
          {enhancedMp3Url && (
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={
                <a href={enhancedMp3Url} download={`${audioId}-enhanced.mp3`}>
                  {t("downloadMp3")}
                </a>
              }
            />
          )}
        </div>
      )}
    </div>
  );
}
