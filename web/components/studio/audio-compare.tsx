"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

interface AudioCompareProps {
  audioId: string;
  accessToken: string;
  enhancedReady: boolean;
}

export function AudioCompare({ audioId, accessToken, enhancedReady }: AudioCompareProps) {
  const t = useTranslations("studio");
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [enhancedWavUrl, setEnhancedWavUrl] = useState<string | null>(null);
  const [enhancedMp3Url, setEnhancedMp3Url] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const objectUrls: string[] = [];

    // <audio>/<a> elements can't send an Authorization header, so every
    // authenticated file is fetched as a blob and re-exposed as an object URL.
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

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="text-sm font-medium">{t("original")}</p>
        {originalUrl ? (
          <audio controls src={originalUrl} className="w-full" />
        ) : (
          <p className="text-sm text-muted-foreground">{t("notReady")}</p>
        )}
      </div>
      <div className="space-y-1">
        <p className="text-sm font-medium">{t("enhanced")}</p>
        {enhancedWavUrl ? (
          <>
            <audio id="enhanced-audio-player" controls src={enhancedWavUrl} className="w-full" />
            <div className="flex gap-2 pt-1">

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
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{t("notReady")}</p>
        )}
      </div>
    </div>
  );
}
