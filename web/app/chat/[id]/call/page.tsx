"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { AppHeader } from "@/components/app-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuthBootstrap } from "@/hooks/use-auth-bootstrap";
import { useCall } from "@/hooks/use-call";
import { useLiveAudio } from "@/hooks/use-live-audio";
import { api } from "@/lib/api";

export default function CallPage() {
  const t = useTranslations("call");
  const tc = useTranslations("common");
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const conversationId = params.id;
  const { accessToken, user, isLoading } = useAuthBootstrap();

  const [error, setError] = useState<string | null>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!isLoading && !accessToken) {
      router.replace("/login");
    }
  }, [isLoading, accessToken, router]);

  const conversationsQuery = useQuery({
    queryKey: ["conversations", accessToken],
    queryFn: () => api.getConversations(accessToken as string),
    enabled: Boolean(accessToken),
  });
  const conversation = conversationsQuery.data?.find((c) => c.id === conversationId);
  const peer = conversation?.members.find((m) => m.id !== user?.id);

  const modelsQuery = useQuery({
    queryKey: ["models", accessToken],
    queryFn: () => api.models(accessToken as string),
    enabled: Boolean(accessToken),
  });
  const modelId = modelsQuery.data?.find((m) => m.supportsStreaming && m.isDefault)?.id
    ?? modelsQuery.data?.find((m) => m.supportsStreaming)?.id;

  const playFrameRef = useRef<(frame: ArrayBuffer) => void>(() => {});
  const sendFrameRef = useRef<(frame: ArrayBuffer) => void>(() => {});

  const liveAudio = useLiveAudio({ onFrame: (frame) => sendFrameRef.current(frame) });
  const call = useCall({
    accessToken,
    roomId: conversationId,
    modelId,
    onEnhancedAudioFrame: (frame) => playFrameRef.current(frame),
  });
  useEffect(() => {
    playFrameRef.current = liveAudio.playFrame;
  }, [liveAudio.playFrame]);
  useEffect(() => {
    sendFrameRef.current = call.sendFrame;
  }, [call.sendFrame]);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = call.localStream;
    }
  }, [call.localStream]);
  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = call.remoteStream;
    }
  }, [call.remoteStream]);

  // FR-LIVE-6: same sustained-slow-server handling as /live — stop sending
  // audio rather than leaving the user talking into a dead pipe.
  useEffect(() => {
    if (call.warning?.code === "SLOW_SERVER" && (call.status === "active" || call.status === "waiting")) {
      liveAudio.stop();
      void call.leave();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to a new warning arriving
  }, [call.warning]);

  useEffect(() => {
    return () => {
      liveAudio.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cleanup only, on unmount
  }, []);

  async function handleJoin() {
    setError(null);
    if (!modelId) return;
    try {
      await liveAudio.start();
      await call.join();
    } catch {
      liveAudio.stop();
      setError(t("cameraError"));
    }
  }

  async function handleLeave() {
    liveAudio.stop();
    await call.leave();
  }

  if (isLoading || !accessToken) {
    return (
      <main className="flex flex-1 items-center justify-center p-4">
        <p className="text-muted-foreground">{tc("loading")}</p>
      </main>
    );
  }

  const isConnected = call.status === "waiting" || call.status === "negotiating" || call.status === "active";
  const reasonLabel =
    call.endedReason === "peer-left"
      ? t("reasonPeerLeft")
      : call.endedReason === "peer-disconnected"
        ? t("reasonPeerDisconnected")
        : null;

  return (
    <div className="dark min-h-screen bg-[#050303] px-4 py-6 text-on-surface selection:bg-primary-container selection:text-white md:px-8">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-8">
        <AppHeader user={user} />

        <main className="mx-auto flex h-[calc(100vh-140px)] w-full max-w-4xl flex-col">

      <div className="flex flex-1 flex-col gap-3 overflow-hidden pt-4">
        <div className="flex items-center justify-between border-b pb-2">
          <Link
            href={`/chat/${conversationId}`}
            className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            ← {t("backToChat")}
          </Link>
          <span className="text-xs font-semibold">{peer ? peer.name : t("title")}</span>
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {modelsQuery.isError && (
          <Alert variant="destructive">
            <AlertDescription className="flex items-center justify-between gap-3">
              <span>{tc("loadError")}</span>
              <Button variant="outline" size="sm" onClick={() => modelsQuery.refetch()}>
                {tc("retry")}
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {call.warning?.code === "SLOW_SERVER" && (
          <Alert variant="destructive">
            <AlertDescription>{t("warningSlowServer")}</AlertDescription>
          </Alert>
        )}
        {call.warning?.code === "DROPPED_FRAMES" && (
          <Alert>
            <AlertDescription>{t("warningDroppedFrames")}</AlertDescription>
          </Alert>
        )}

        <Card className="flex flex-1 flex-col overflow-hidden">
          <CardContent className="relative flex flex-1 flex-col p-0">
            <div className="relative flex-1 bg-black">
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className="h-full w-full object-contain"
              />
              {!call.remoteStream && (
                <div className="absolute inset-0 flex items-center justify-center text-sm text-white/70">
                  {call.status === "idle" || call.status === "ended"
                    ? null
                    : call.status === "connecting"
                      ? t("statusConnecting")
                      : call.status === "waiting"
                        ? t("statusWaiting")
                        : t("statusNegotiating")}
                </div>
              )}

              {call.localStream && (
                <div className="absolute bottom-3 right-3 h-28 w-20 overflow-hidden rounded-md border border-white/30 bg-black shadow-lg sm:h-36 sm:w-24">
                  <video
                    ref={localVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute bottom-0.5 left-1 text-[9px] text-white/80">{t("you")}</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-t p-3">
              <div className="text-xs text-muted-foreground">
                {call.status === "active" && t("statusActive")}
                {call.status === "ended" && (reasonLabel ?? t("statusEnded"))}
                {call.stats && call.status === "active" && (
                  <span className="ml-2">
                    {t("latency")}: {call.stats.latencyMs.toFixed(0)} ms
                  </span>
                )}
              </div>
              {isConnected ? (
                <Button variant="destructive" onClick={handleLeave}>
                  {t("leave")}
                </Button>
              ) : (
                <Button onClick={handleJoin} disabled={!modelId}>
                  {call.status === "ended" ? t("joinAnother") : t("join")}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
        </main>
      </div>
    </div>
  );
}
