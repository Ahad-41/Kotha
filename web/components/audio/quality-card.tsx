"use client";

import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";

interface QualityCardProps {
  audioId: string;
  accessToken: string;
}

export function QualityCard({ audioId, accessToken }: QualityCardProps) {
  const qualityQuery = useQuery({
    queryKey: ["quality", audioId, accessToken],
    queryFn: () => api.getQuality(accessToken, audioId),
    enabled: Boolean(audioId && accessToken),
  });

  if (qualityQuery.isLoading) {
    return (
      <Card className="border-dashed">
        <CardContent className="pt-6">
          <p className="text-xs text-muted-foreground animate-pulse">Calculating audio quality metrics...</p>
        </CardContent>
      </Card>
    );
  }

  if (qualityQuery.isError || !qualityQuery.data) {
    return null;
  }

  const { before, after, noiseType } = qualityQuery.data;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="bg-muted/30 pb-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <CardTitle className="text-sm font-semibold">Audio Quality & Noise Analysis</CardTitle>
          <span className="self-start sm:self-auto rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
            Detected: {noiseType}
          </span>
        </div>
      </CardHeader>
      <CardContent className="pt-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 text-xs">
          <div className="rounded-lg border p-3 bg-card space-y-1.5">
            <p className="font-semibold text-muted-foreground uppercase tracking-wider text-[10px]">
              Original Audio
            </p>
            <div className="flex justify-between">
              <span className="text-muted-foreground">SNR:</span>
              <span className="font-medium">{before.snrDb} dB</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Speech Clarity (SIG):</span>
              <span className="font-medium">{before.dnsmos.sig} / 5.0</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Background Noise (BAK):</span>
              <span className="font-medium">{before.dnsmos.bak} / 5.0</span>
            </div>
            <div className="flex justify-between border-t pt-1 font-semibold">
              <span>Overall MOS:</span>
              <span className="text-primary">{before.dnsmos.ovr} / 5.0</span>
            </div>
          </div>

          <div className="rounded-lg border border-primary/30 p-3 bg-primary/5 space-y-1.5">
            <p className="font-semibold text-primary uppercase tracking-wider text-[10px]">
              Enhanced Audio
            </p>
            {after ? (
              <>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">SNR:</span>
                  <span className="font-medium text-green-600 dark:text-green-400">
                    {after.snrDb} dB {after.snrDb > before.snrDb ? `(+${(after.snrDb - before.snrDb).toFixed(1)} dB)` : ''}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Speech Clarity (SIG):</span>
                  <span className="font-medium">{after.dnsmos.sig} / 5.0</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Background Noise (BAK):</span>
                  <span className="font-medium text-green-600 dark:text-green-400">
                    {after.dnsmos.bak} / 5.0
                  </span>
                </div>
                <div className="flex justify-between border-t border-primary/20 pt-1 font-semibold">
                  <span>Overall MOS:</span>
                  <span className="text-primary font-bold">{after.dnsmos.ovr} / 5.0</span>
                </div>
              </>
            ) : (
              <p className="text-muted-foreground italic pt-2">Enhanced audio not ready yet</p>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
