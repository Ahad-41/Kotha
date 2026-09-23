"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneOff,
  RotateCcw,
  ScreenShare,
  Send,
  Settings,
  Sparkles,
  Video,
  VideoOff,
  Volume2,
  X,
  MessageSquare,
  Activity,
  ShieldCheck,
  Radio,
} from "lucide-react";
import { AppHeader } from "@/components/app-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { useAuthBootstrap } from "@/hooks/use-auth-bootstrap";
import { useCall } from "@/hooks/use-call";
import { useLiveAudio } from "@/hooks/use-live-audio";
import { api, type MessageItem } from "@/lib/api";

function CallPageInner() {
  const t = useTranslations("call");
  const tc = useTranslations("common");
  const router = useRouter();
  const searchParams = useSearchParams();
  const params = useParams<{ id: string }>();
  const conversationId = params.id;
  const { accessToken, user, isLoading } = useAuthBootstrap();
  const queryClient = useQueryClient();

  const requestedType = searchParams.get("type");
  const isInitialVideo = requestedType === "video";

  // Navigation protection
  useEffect(() => {
    if (!isLoading && !accessToken) {
      router.replace("/login");
    }
  }, [isLoading, accessToken, router]);

  // Load conversation & peer info
  const conversationsQuery = useQuery({
    queryKey: ["conversations", accessToken],
    queryFn: () => api.getConversations(accessToken as string),
    enabled: Boolean(accessToken),
  });
  const conversation = conversationsQuery.data?.find((c) => c.id === conversationId);
  const peer = conversation?.members.find((m) => m.id !== user?.id);

  // Load streaming model
  const modelsQuery = useQuery({
    queryKey: ["models", accessToken],
    queryFn: () => api.models(accessToken as string),
    enabled: Boolean(accessToken),
  });
  const modelId =
    modelsQuery.data?.find((m) => m.supportsStreaming && m.isDefault)?.id ??
    modelsQuery.data?.find((m) => m.supportsStreaming)?.id;

  // Local media & UI state
  const [error, setError] = useState<string | null>(null);
  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isCallChatOpen, setIsCallChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [hasUnreadInCallMessages, setHasUnreadInCallMessages] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Lobby pre-join state
  const [isInLobby, setIsInLobby] = useState(true);
  const [lobbyMicMuted, setLobbyMicMuted] = useState(false);
  const [lobbyCamMuted, setLobbyCamMuted] = useState(!isInitialVideo);
  const [lobbyMicLevel, setLobbyMicLevel] = useState(0);
  const lobbyStreamRef = useRef<MediaStream | null>(null);
  const lobbyVideoRef = useRef<HTMLVideoElement>(null);

  // Call duration counter
  const [durationSeconds, setDurationSeconds] = useState(0);

  // Video element refs
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const chatMessagesEndRef = useRef<HTMLDivElement>(null);

  // Audio relays
  const playFrameRef = useRef<(frame: ArrayBuffer) => void>(() => {});
  const sendFrameRef = useRef<(frame: ArrayBuffer) => void>(() => {});

  const liveAudio = useLiveAudio({
    onFrame: (frame) => sendFrameRef.current(frame),
  });

  const call = useCall({
    accessToken,
    roomId: conversationId,
    modelId,
    video: isInitialVideo && !lobbyCamMuted,
    onEnhancedAudioFrame: (frame) => playFrameRef.current(frame),
  });

  useEffect(() => {
    playFrameRef.current = liveAudio.playFrame;
  }, [liveAudio.playFrame]);

  useEffect(() => {
    sendFrameRef.current = call.sendFrame;
  }, [call.sendFrame]);

  // Connect video streams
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

  // Handle slow server warnings
  useEffect(() => {
    if (call.warning?.code === "SLOW_SERVER" && (call.status === "active" || call.status === "waiting")) {
      liveAudio.stop();
      void call.leave();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call.warning]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      liveAudio.stop();
      lobbyStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Duration timer
  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;
    if (call.status === "active") {
      interval = setInterval(() => {
        setDurationSeconds((sec) => sec + 1);
      }, 1000);
    } else if (call.status === "idle" || isInLobby) {
      setDurationSeconds(0);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [call.status, isInLobby]);

  // Lobby Preview stream initialization
  useEffect(() => {
    if (!isInLobby) return;

    let audioContext: AudioContext | null = null;
    let animId: number | null = null;

    async function initLobbyPreview() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: isInitialVideo && !lobbyCamMuted,
          audio: true,
        });
        lobbyStreamRef.current = stream;

        if (lobbyVideoRef.current && isInitialVideo && !lobbyCamMuted) {
          lobbyVideoRef.current.srcObject = stream;
        }

        // Voice activity meter in lobby
        audioContext = new AudioContext();
        const source = audioContext.createMediaStreamSource(stream);
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        const updateLobbyMeter = () => {
          if (lobbyMicMuted) {
            setLobbyMicLevel(0);
          } else {
            analyser.getByteFrequencyData(dataArray);
            let sum = 0;
            for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
            const avg = sum / dataArray.length;
            setLobbyMicLevel(Math.min(100, Math.round((avg / 120) * 100)));
          }
          animId = requestAnimationFrame(updateLobbyMeter);
        };
        animId = requestAnimationFrame(updateLobbyMeter);
      } catch {
        // Fallback or permission prompt denied
      }
    }

    void initLobbyPreview();

    return () => {
      if (animId !== null) cancelAnimationFrame(animId);
      audioContext?.close().catch(() => {});
      lobbyStreamRef.current?.getTracks().forEach((t) => t.stop());
      lobbyStreamRef.current = null;
    };
  }, [isInLobby, isInitialVideo, lobbyCamMuted, lobbyMicMuted]);

  // Toggle lobby camera preview
  const toggleLobbyCam = async () => {
    const next = !lobbyCamMuted;
    setLobbyCamMuted(next);
    const stream = lobbyStreamRef.current;
    if (stream) {
      stream.getVideoTracks().forEach((track) => {
        track.enabled = !next;
      });
      if (next) {
        stream.getVideoTracks().forEach((track) => track.stop());
      } else {
        try {
          const newCamStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          const newTrack = newCamStream.getVideoTracks()[0];
          stream.addTrack(newTrack);
          if (lobbyVideoRef.current) {
            lobbyVideoRef.current.srcObject = stream;
          }
        } catch {
          setLobbyCamMuted(true);
        }
      }
    }
  };

  // Toggle lobby mic preview
  const toggleLobbyMic = () => {
    const next = !lobbyMicMuted;
    setLobbyMicMuted(next);
    lobbyStreamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !next;
    });
  };

  // Fullscreen toggle
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void stageContainerRef.current?.requestFullscreen?.();
      setIsFullscreen(true);
    } else {
      void document.exitFullscreen?.();
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const handleFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", handleFs);
    return () => document.removeEventListener("fullscreenchange", handleFs);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) {
        return;
      }
      if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        liveAudio.toggleMute();
      } else if (e.key === "v" || e.key === "V") {
        e.preventDefault();
        void call.toggleVideo();
      } else if (e.key === "c" || e.key === "C") {
        e.preventDefault();
        setIsCallChatOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setIsCallChatOpen(false);
        setIsSettingsOpen(false);
        setIsLeaveModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [liveAudio, call]);

  // Join Call from Lobby
  async function handleJoinCall() {
    setError(null);
    if (!modelId) return;

    // Clean up lobby preview media before starting actual call pipes
    lobbyStreamRef.current?.getTracks().forEach((t) => t.stop());
    lobbyStreamRef.current = null;
    setIsInLobby(false);

    try {
      await liveAudio.start();
      if (lobbyMicMuted) {
        liveAudio.toggleMute();
      }
      await call.join();
    } catch {
      liveAudio.stop();
      setError(t("cameraError"));
      setIsInLobby(true);
    }
  }

  // End / Leave Call
  async function handleLeaveCall() {
    liveAudio.stop();
    await call.leave();
  }

  // In-Call Messages Query
  const messagesQuery = useQuery({
    queryKey: ["chat-messages", conversationId, accessToken],
    queryFn: () => api.getMessages(accessToken as string, conversationId),
    enabled: Boolean(accessToken && conversationId && isCallChatOpen),
    refetchInterval: isCallChatOpen ? 3000 : false,
  });

  const sendMutation = useMutation({
    mutationFn: (text: string) =>
      api.sendMessage(accessToken as string, conversationId, { type: "text", body: text }),
    onSuccess: () => {
      setChatInput("");
      void queryClient.invalidateQueries({ queryKey: ["chat-messages", conversationId] });
      setTimeout(() => {
        chatMessagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 100);
    },
  });

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || sendMutation.isPending) return;
    sendMutation.mutate(chatInput.trim());
  };

  // Helper formatting for duration
  const formatTimer = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${mins.toString().padStart(2, "0")}:${rem.toString().padStart(2, "0")}`;
  };

  if (isLoading || !accessToken) {
    return (
      <main className="flex min-h-screen items-center justify-center p-4 bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <p className="text-xs text-muted-foreground">{tc("loading")}</p>
        </div>
      </main>
    );
  }

  const isConnected =
    call.status === "waiting" || call.status === "negotiating" || call.status === "active";
  const isCallEnded = call.status === "ended";

  const reasonLabel =
    call.endedReason === "peer-left"
      ? t("reasonPeerLeft")
      : call.endedReason === "peer-disconnected"
        ? t("reasonPeerDisconnected")
        : t("statusEnded");

  // ==========================================
  // RENDER STATE 1: CALL ENDED SUMMARY
  // ==========================================
  if (isCallEnded) {
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col p-4 sm:p-6 transition-colors duration-300">
        <AppHeader user={user} />
        <main className="flex flex-1 items-center justify-center p-4">
          <Card className="w-full max-w-md border-border/80 shadow-2xl bg-card/90 backdrop-blur-xl">
            <CardContent className="flex flex-col items-center gap-6 p-8 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-rose-500/10 text-rose-500 border border-rose-500/20 shadow-xl shadow-rose-500/10 animate-bounce">
                <PhoneOff className="h-9 w-9" />
              </div>

              <div className="space-y-1.5">
                <h2 className="text-2xl font-bold tracking-tight">{t("callEndedSummary")}</h2>
                <p className="text-sm text-muted-foreground">{reasonLabel}</p>
              </div>

              {durationSeconds > 0 && (
                <div className="flex items-center gap-2 rounded-xl bg-surface-container px-4 py-2 border border-border/60 text-xs">
                  <Activity className="h-4 w-4 text-primary" />
                  <span className="text-muted-foreground">{t("callDuration")}:</span>
                  <span className="font-mono font-semibold text-foreground">{formatTimer(durationSeconds)}</span>
                </div>
              )}

              <div className="flex w-full flex-col gap-2.5 pt-2">
                <Button
                  onClick={() => {
                    setIsInLobby(true);
                    setDurationSeconds(0);
                    void handleJoinCall();
                  }}
                  className="h-11 w-full gap-2 rounded-xl font-semibold shadow-md shadow-primary/20"
                >
                  <RotateCcw className="h-4 w-4" />
                  {t("callAgain")}
                </Button>
                <Link href={`/chat/${conversationId}`} className="w-full">
                  <Button variant="outline" className="h-11 w-full gap-2 rounded-xl border-border">
                    <ArrowLeft className="h-4 w-4" />
                    {t("returnToChat")}
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  // ==========================================
  // RENDER STATE 2: PRE-JOIN GREEN ROOM (LOBBY)
  // ==========================================
  if (isInLobby) {
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col p-3 sm:p-6 transition-colors duration-300">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
          <AppHeader user={user} />

          <div className="flex items-center justify-between border-b border-border/80 pb-3">
            <Link
              href={`/chat/${conversationId}`}
              className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {t("backToChat")}
            </Link>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary border border-primary/20">
                {isInitialVideo ? <Video className="h-3 w-3" /> : <Phone className="h-3 w-3" />}
                {isInitialVideo ? t("videoCall") : t("audioCall")}
              </span>
            </div>
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center py-4 sm:py-8">
            {/* Left: Device Mirror Preview Card */}
            <div className="lg:col-span-7 flex flex-col gap-3">
              <div className="relative aspect-video w-full overflow-hidden rounded-3xl border border-border/80 bg-zinc-950 shadow-2xl flex items-center justify-center">
                {isInitialVideo && !lobbyCamMuted ? (
                  <video
                    ref={lobbyVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className="h-full w-full object-cover scale-x-[-1]"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center gap-3 p-6 text-center">
                    <div className="relative flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-tr from-primary/30 to-primary/10 border border-primary/30 shadow-2xl">
                      <span className="text-3xl font-bold text-primary">
                        {user?.name?.charAt(0).toUpperCase() ?? "ME"}
                      </span>
                      {lobbyMicLevel > 15 && (
                        <span className="absolute inset-0 rounded-full border-2 border-emerald-400 animate-ping opacity-75" />
                      )}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-white">{user?.name ?? t("you")}</p>
                      <p className="text-xs text-zinc-400">
                        {lobbyCamMuted ? t("audioOnlyMode") : t("waitingForCamera")}
                      </p>
                    </div>
                  </div>
                )}

                {/* Floating Preview Media Toggles */}
                <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-3 rounded-full bg-zinc-900/80 backdrop-blur-md px-3 py-1.5 border border-white/10 shadow-lg">
                  <button
                    type="button"
                    onClick={toggleLobbyMic}
                    className={`flex h-10 w-10 items-center justify-center rounded-full transition-all ${
                      lobbyMicMuted
                        ? "bg-rose-500/20 text-rose-400 border border-rose-500/40 hover:bg-rose-500/30"
                        : "bg-white/10 text-white hover:bg-white/20"
                    }`}
                    title={lobbyMicMuted ? t("unmuteMic") : t("muteMic")}
                  >
                    {lobbyMicMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={toggleLobbyCam}
                    className={`flex h-10 w-10 items-center justify-center rounded-full transition-all ${
                      lobbyCamMuted
                        ? "bg-rose-500/20 text-rose-400 border border-rose-500/40 hover:bg-rose-500/30"
                        : "bg-white/10 text-white hover:bg-white/20"
                    }`}
                    title={lobbyCamMuted ? t("turnOnCam") : t("turnOffCam")}
                  >
                    {lobbyCamMuted ? <VideoOff className="h-4 w-4" /> : <Video className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Mic Volume Activity Meter */}
              <div className="flex items-center gap-3 rounded-2xl bg-surface-container/60 px-4 py-3 border border-border/60">
                <Volume2 className="h-4 w-4 text-muted-foreground shrink-0" />
                <div className="flex-1 space-y-1">
                  <div className="flex justify-between text-[11px] text-muted-foreground">
                    <span>{t("micTesting")}</span>
                    <span className="font-mono">{lobbyMicLevel}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-surface-container-highest">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all duration-75"
                      style={{ width: `${lobbyMicLevel}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Call Room Overview & Join Action Card */}
            <div className="lg:col-span-5 flex flex-col gap-6">
              <div className="space-y-2">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{t("readyToJoin")}</h1>
                <p className="text-sm text-muted-foreground">{t("lobbySubtitle")}</p>
              </div>

              {/* Peer Profile Highlight */}
              <div className="flex items-center gap-4 rounded-2xl border border-border/80 bg-card p-4 shadow-sm">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary font-bold text-xl border border-primary/20">
                  {peer?.name?.charAt(0).toUpperCase() ?? "P"}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold text-base truncate">{peer?.name ?? t("title")}</h3>
                  <p className="text-xs text-muted-foreground">
                    {isInitialVideo ? t("videoCall") : t("audioCall")}
                  </p>
                </div>
              </div>

              {/* DPDFNet AI Noise Cancellation feature badge */}
              <div className="flex items-start gap-3 rounded-2xl border border-primary/20 bg-primary/5 p-4">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div className="text-xs">
                  <p className="font-semibold text-foreground">{t("aiDenoiseActive")}</p>
                  <p className="text-muted-foreground mt-0.5">
                    Studio-grade neural noise suppression powered by Kotha&apos;s real-time DPDFNet model.
                  </p>
                </div>
              </div>

              {/* Actions */}
              <div className="flex flex-col gap-3 pt-2">
                <Button
                  onClick={handleJoinCall}
                  disabled={!modelId}
                  className="h-12 w-full gap-2.5 rounded-2xl text-sm font-semibold shadow-lg shadow-primary/25 bg-gradient-to-r from-primary to-primary/85 hover:from-primary/95 hover:to-primary"
                >
                  <Phone className="h-4 w-4" />
                  {t("joinCall")}
                </Button>

                <Button
                  variant="outline"
                  onClick={() => setIsSettingsOpen(true)}
                  className="h-11 w-full gap-2 rounded-2xl border-border text-xs"
                >
                  <Settings className="h-4 w-4 text-muted-foreground" />
                  {t("deviceSettings")}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // RENDER STATE 3: IN-CALL THEATER STAGE
  // ==========================================
  return (
    <div
      ref={stageContainerRef}
      className="relative flex h-[100dvh] w-full flex-col bg-zinc-950 text-white overflow-hidden select-none"
    >
      {/* 1. TOP FLOATING HUD BAR */}
      <div className="absolute top-4 left-4 right-4 z-30 flex items-center justify-between pointer-events-none">
        {/* Left: Peer info and call badge */}
        <div className="pointer-events-auto flex items-center gap-2.5 rounded-2xl bg-zinc-900/80 backdrop-blur-xl px-3.5 py-2 border border-white/10 shadow-2xl">
          <div className="relative flex h-8 w-8 items-center justify-center rounded-xl bg-primary/20 text-primary text-xs font-bold border border-primary/30">
            {peer?.name?.charAt(0).toUpperCase() ?? "P"}
            {liveAudio.remoteAudioLevel > 15 && (
              <span className="absolute -top-1 -right-1 flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500" />
              </span>
            )}
          </div>
          <div className="flex flex-col">
            <span className="text-xs font-semibold leading-tight text-zinc-100">{peer?.name ?? t("title")}</span>
            <span className="text-[10px] text-zinc-400 font-mono">
              {call.status === "active" ? formatTimer(durationSeconds) : t("statusConnecting")}
            </span>
          </div>
        </div>

        {/* Center: Live Call Health & AI Pill */}
        <div className="hidden md:flex pointer-events-auto items-center gap-2 rounded-2xl bg-zinc-900/80 backdrop-blur-xl px-3.5 py-1.5 border border-white/10 shadow-2xl text-[11px]">
          <div className="flex items-center gap-1.5 text-emerald-400 font-medium">
            <Sparkles className="h-3.5 w-3.5" />
            <span>DPDFNet AI</span>
          </div>
          <span className="text-white/20">|</span>
          {call.stats && call.status === "active" ? (
            <div className="flex items-center gap-2 font-mono text-[10px] text-zinc-300">
              <span className="inline-flex items-center gap-1">
                <Radio className="h-3 w-3 text-emerald-400 animate-pulse" />
                {call.stats.latencyMs.toFixed(0)}ms
              </span>
              <span className="text-zinc-500">•</span>
              <span>RTF {call.stats.rtf.toFixed(2)}x</span>
            </div>
          ) : (
            <span className="text-zinc-400 text-[10px]">
              {call.status === "waiting"
                ? t("statusWaiting")
                : call.status === "negotiating"
                  ? t("statusNegotiating")
                  : t("statusConnecting")}
            </span>
          )}
        </div>

        {/* Right: Fullscreen Toggle */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={toggleFullscreen}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900/80 backdrop-blur-xl border border-white/10 text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors shadow-2xl"
            title={isFullscreen ? t("exitFullscreen") : t("fullscreen")}
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* 2. MAIN THEATER STAGE */}
      <div className="relative flex-1 flex items-center justify-center p-3 sm:p-6 overflow-hidden">
        {/* Subtle Ambient Radial Glow */}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_rgba(120,40,200,0.08)_0%,_transparent_70%)] pointer-events-none" />

        {/* If remote video is active: Full Stage Video Stream */}
        {call.isRemoteVideoActive && call.remoteStream ? (
          <div className="relative h-full w-full max-w-6xl rounded-3xl overflow-hidden border border-white/10 bg-black shadow-2xl flex items-center justify-center">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="h-full w-full object-contain"
            />
            {/* Peer Name Overlay Tag */}
            <div className="absolute bottom-4 left-4 flex items-center gap-2 rounded-xl bg-black/60 backdrop-blur-md px-3 py-1.5 text-xs text-white border border-white/10">
              <span className="font-medium">{peer?.name ?? "Participant"}</span>
              {liveAudio.remoteAudioLevel > 15 && (
                <span className="flex h-2 w-2 rounded-full bg-emerald-500 animate-ping" />
              )}
            </div>
          </div>
        ) : (
          /* Audio Call Layout / Remote Video Off Layout */
          <div className="relative flex flex-col items-center justify-center gap-6 max-w-lg w-full p-8 text-center">
            {/* Concentric Animated Soundwave Ripples */}
            <div className="relative flex items-center justify-center">
              {liveAudio.remoteAudioLevel > 15 && (
                <>
                  <div
                    className="absolute rounded-full border border-primary/30 bg-primary/5 transition-all duration-150 animate-ping"
                    style={{
                      width: `${140 + liveAudio.remoteAudioLevel * 0.8}px`,
                      height: `${140 + liveAudio.remoteAudioLevel * 0.8}px`,
                    }}
                  />
                  <div
                    className="absolute rounded-full border border-emerald-500/20 bg-emerald-500/5 transition-all duration-200"
                    style={{
                      width: `${170 + liveAudio.remoteAudioLevel * 1.2}px`,
                      height: `${170 + liveAudio.remoteAudioLevel * 1.2}px`,
                    }}
                  />
                </>
              )}

              {/* Large Avatar */}
              <div className="relative z-10 flex h-32 w-32 items-center justify-center rounded-full bg-gradient-to-tr from-primary/30 via-primary/20 to-primary/5 border-2 border-primary/40 shadow-2xl shadow-primary/20">
                <span className="text-5xl font-bold text-primary">
                  {peer?.name?.charAt(0).toUpperCase() ?? "P"}
                </span>
              </div>
            </div>

            {/* Peer info & live speaking badge */}
            <div className="space-y-1.5 z-10">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">{peer?.name ?? t("title")}</h2>
              <div className="flex items-center justify-center gap-2">
                {liveAudio.remoteAudioLevel > 15 ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-0.5 text-xs font-medium text-emerald-400 border border-emerald-500/30">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    {t("speaking")}
                  </span>
                ) : (
                  <span className="text-xs text-zinc-400">
                    {call.status === "active"
                      ? t("statusActive")
                      : call.status === "waiting"
                        ? t("statusWaiting")
                        : t("statusNegotiating")}
                  </span>
                )}
              </div>
            </div>

            {/* Dynamic Soundwave Spectrum Bars */}
            <div className="flex items-center justify-center gap-1 h-8 z-10 pt-2">
              {[4, 8, 14, 18, 12, 6, 16, 22, 18, 10, 6, 12, 16, 8].map((baseHeight, idx) => {
                const dynamicHeight =
                  liveAudio.remoteAudioLevel > 10
                    ? Math.min(32, Math.max(4, baseHeight * (liveAudio.remoteAudioLevel / 35)))
                    : 4;
                return (
                  <div
                    key={idx}
                    className="w-1 rounded-full bg-gradient-to-t from-primary/40 to-primary transition-all duration-75"
                    style={{ height: `${dynamicHeight}px` }}
                  />
                );
              })}
            </div>
          </div>
        )}

        {/* Floating PiP (Local User Preview Video) */}
        {call.localStream && !call.isVideoMuted && (
          <div className="absolute bottom-24 right-4 sm:right-8 z-30 h-32 w-24 sm:h-44 sm:w-32 overflow-hidden rounded-2xl border border-white/20 bg-black shadow-2xl transition-transform hover:scale-105">
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full object-cover scale-x-[-1]"
            />
            <div className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white">
              <span>{t("you")}</span>
              {liveAudio.isMuted && <MicOff className="h-2.5 w-2.5 text-rose-400" />}
            </div>
          </div>
        )}
      </div>

      {/* 3. IN-CALL CHAT DRAWER */}
      {isCallChatOpen && (
        <aside className="absolute top-0 right-0 bottom-0 z-40 w-full sm:w-96 bg-zinc-900/95 backdrop-blur-2xl border-l border-white/10 flex flex-col shadow-2xl transition-all animate-in slide-in-from-right duration-200">
          <div className="flex items-center justify-between border-b border-white/10 p-4">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-primary" />
              <h3 className="font-semibold text-sm text-white">{t("inCallChat")}</h3>
            </div>
            <button
              type="button"
              onClick={() => setIsCallChatOpen(false)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Messages Feed */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messagesQuery.data && messagesQuery.data.length > 0 ? (
              messagesQuery.data.map((msg: MessageItem) => {
                const isMe = msg.sender.id === user?.id;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                        isMe
                          ? "bg-primary text-white rounded-tr-none shadow-md shadow-primary/20"
                          : "bg-zinc-800 text-zinc-200 rounded-tl-none border border-white/5"
                      }`}
                    >
                      <p>{msg.body ?? (msg.type === "voice" ? "🎤 Voice message" : "")}</p>
                    </div>
                    <span className="text-[10px] text-zinc-500 mt-1 px-1">
                      {new Date(msg.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                );
              })
            ) : (
              <div className="flex h-full flex-col items-center justify-center text-center p-6">
                <MessageSquare className="h-8 w-8 text-zinc-600 mb-2" />
                <p className="text-xs text-zinc-400">{t("noMessagesInCall")}</p>
              </div>
            )}
            <div ref={chatMessagesEndRef} />
          </div>

          {/* In-Call Chat Input Form */}
          <form onSubmit={handleSendMessage} className="border-t border-white/10 p-3 flex gap-2">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={t("inCallChatPlaceholder")}
              className="flex-1 rounded-xl bg-zinc-800/80 px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-primary border border-white/10"
            />
            <Button
              type="submit"
              size="sm"
              disabled={!chatInput.trim() || sendMutation.isPending}
              className="h-8 px-3 rounded-xl gap-1 text-xs"
            >
              <Send className="h-3.5 w-3.5" />
            </Button>
          </form>
        </aside>
      )}

      {/* 4. FLOATING BOTTOM CONTROL DOCK (ZOOM / GOOGLE MEET STYLE) */}
      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 sm:gap-3 rounded-2xl bg-zinc-900/90 backdrop-blur-2xl px-4 py-2.5 border border-white/10 shadow-2xl shadow-black/80">
        {/* Mic Toggle Button with Voice Speaking Ring */}
        <div className="relative flex items-center justify-center">
          {liveAudio.localAudioLevel > 15 && !liveAudio.isMuted && (
            <span className="absolute inset-0 rounded-full border-2 border-emerald-400 animate-ping opacity-75" />
          )}
          <button
            type="button"
            onClick={liveAudio.toggleMute}
            className={`flex h-11 w-11 items-center justify-center rounded-xl transition-all shadow-md ${
              liveAudio.isMuted
                ? "bg-rose-500/20 text-rose-400 border border-rose-500/40 hover:bg-rose-500/30"
                : "bg-zinc-800 text-white hover:bg-zinc-700 border border-white/10"
            }`}
            title={liveAudio.isMuted ? `${t("unmuteMic")} (M)` : `${t("muteMic")} (M)`}
          >
            {liveAudio.isMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </button>
        </div>

        {/* Camera Toggle Button */}
        <button
          type="button"
          onClick={() => void call.toggleVideo()}
          className={`flex h-11 w-11 items-center justify-center rounded-xl transition-all shadow-md ${
            call.isVideoMuted
              ? "bg-rose-500/20 text-rose-400 border border-rose-500/40 hover:bg-rose-500/30"
              : "bg-zinc-800 text-white hover:bg-zinc-700 border border-white/10"
          }`}
          title={call.isVideoMuted ? `${t("turnOnCam")} (V)` : `${t("turnOffCam")} (V)`}
        >
          {call.isVideoMuted ? <VideoOff className="h-5 w-5" /> : <Video className="h-5 w-5" />}
        </button>

        {/* Screen Share Button */}
        <button
          type="button"
          onClick={() => void call.toggleScreenShare()}
          className={`flex h-11 w-11 items-center justify-center rounded-xl transition-all shadow-md ${
            call.isScreenSharing
              ? "bg-blue-600 text-white border border-blue-400 hover:bg-blue-500"
              : "bg-zinc-800 text-white hover:bg-zinc-700 border border-white/10"
          }`}
          title={call.isScreenSharing ? t("stopSharing") : t("shareScreen")}
        >
          <ScreenShare className="h-5 w-5" />
        </button>

        {/* In-Call Chat Drawer Toggle */}
        <button
          type="button"
          onClick={() => setIsCallChatOpen((prev) => !prev)}
          className={`relative flex h-11 w-11 items-center justify-center rounded-xl transition-all shadow-md ${
            isCallChatOpen
              ? "bg-primary text-white border border-primary/60"
              : "bg-zinc-800 text-white hover:bg-zinc-700 border border-white/10"
          }`}
          title={`${t("inCallChat")} (C)`}
        >
          <MessageSquare className="h-5 w-5" />
          {hasUnreadInCallMessages && (
            <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-rose-500" />
          )}
        </button>

        {/* Device Settings Button */}
        <button
          type="button"
          onClick={() => setIsSettingsOpen(true)}
          className="flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-800 text-white hover:bg-zinc-700 border border-white/10 transition-all shadow-md"
          title={t("deviceSettings")}
        >
          <Settings className="h-5 w-5" />
        </button>

        {/* Separator */}
        <div className="h-6 w-px bg-white/15 my-auto" />

        {/* End Call Button */}
        <Button
          variant="destructive"
          onClick={() => setIsLeaveModalOpen(true)}
          className="h-11 px-4 sm:px-5 rounded-xl gap-2 font-semibold shadow-lg shadow-rose-600/30 bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm"
        >
          <PhoneOff className="h-4 w-4" />
          <span>{t("endCall")}</span>
        </Button>
      </div>

      {/* 5. LEAVE CONFIRMATION MODAL */}
      <ConfirmModal
        isOpen={isLeaveModalOpen}
        onClose={() => setIsLeaveModalOpen(false)}
        onConfirm={async () => {
          setIsLeaveModalOpen(false);
          await handleLeaveCall();
        }}
        title="Leave Call?"
        description="Are you sure you want to disconnect from this call?"
        confirmText={t("endCall")}
        cancelText="Cancel"
        variant="danger"
        icon={
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-400 border border-rose-500/20 shadow-lg shadow-rose-500/5">
            <PhoneOff className="h-5 w-5" />
          </div>
        }
      />

      {/* 6. SETTINGS MODAL */}
      {isSettingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <Card className="w-full max-w-md border-white/15 bg-zinc-900 text-white shadow-2xl rounded-3xl">
            <CardContent className="flex flex-col gap-5 p-6">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <Settings className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-base">{t("deviceSettings")}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Status items */}
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between rounded-xl bg-zinc-800/80 p-3 border border-white/5">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-emerald-400" />
                    <span className="font-medium">DPDFNet AI Neural Denoise</span>
                  </div>
                  <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                    ACTIVE
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-zinc-800/80 p-3 border border-white/5">
                  <div className="flex items-center gap-2">
                    <Activity className="h-4 w-4 text-primary" />
                    <span className="font-medium">Audio Pipeline Rate</span>
                  </div>
                  <span className="font-mono text-zinc-300">16 kHz PCM16 Streaming</span>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-zinc-800/80 p-3 border border-white/5">
                  <div className="flex items-center gap-2">
                    <Radio className="h-4 w-4 text-sky-400" />
                    <span className="font-medium">Signaling Transport</span>
                  </div>
                  <span className="font-mono text-zinc-300">WebSocket / WebRTC</span>
                </div>
              </div>

              <Button
                onClick={() => setIsSettingsOpen(false)}
                className="w-full h-10 rounded-xl font-medium text-xs mt-2"
              >
                {t("close")}
              </Button>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

export default function CallPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground text-xs">
          Loading call suite...
        </div>
      }
    >
      <CallPageInner />
    </Suspense>
  );
}
