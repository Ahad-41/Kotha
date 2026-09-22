"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";
import { AppHeader } from "@/components/app-header";
import { FormattedText } from "@/components/formatted-text";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { TerminalPanel } from "@/components/ui/terminal-panel";
import { useAuthBootstrap } from "@/hooks/use-auth-bootstrap";
import { api, MessageItem } from "@/lib/api";

function VoiceMessagePlayer({
  audioId,
  accessToken,
  isEnhanced,
}: {
  audioId: string;
  accessToken: string;
  isEnhanced: boolean;
}) {
  const [audioSrc, setAudioSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const url = isEnhanced ? api.enhancedUrl(audioId, "mp3") : api.originalUrl(audioId);
      const blob = await api.fetchAudioBlob(accessToken, url);
      if (!cancelled && blob) {
        setAudioSrc(URL.createObjectURL(blob));
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [audioId, accessToken, isEnhanced]);

  if (!audioSrc) {
    return <span className="text-xs text-muted-foreground">Loading voice audio...</span>;
  }

  return (
    <div className="flex flex-col gap-1">
      <audio controls src={audioSrc} className="h-8 w-48 sm:w-60" />
      {isEnhanced && (
        <span className="text-[10px] font-semibold text-primary flex items-center gap-1">
          ✨ DPDFNet Cleaned
        </span>
      )}
    </div>
  );
}

export default function ChatDetailPage() {
  const t = useTranslations("common");
  const tChat = useTranslations("chat");
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const conversationId = params.id;
  const queryClient = useQueryClient();
  const { accessToken, user, isLoading } = useAuthBootstrap();

  const [inputText, setInputText] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [mediaRecorder, setMediaRecorder] = useState<MediaRecorder | null>(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [autoClean, setAutoClean] = useState(true);
  const [streamingAiText, setStreamingAiText] = useState<string | null>(null);
  const [otherUserTyping, setOtherUserTyping] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (!isLoading && !accessToken) {
      router.replace("/login");
    }
  }, [isLoading, accessToken, router]);

  const messagesQuery = useQuery({
    queryKey: ["chat-messages", conversationId, accessToken],
    queryFn: () => api.getMessages(accessToken as string, conversationId),
    enabled: Boolean(accessToken && conversationId),
  });

  // Socket.IO real-time connection
  useEffect(() => {
    if (!accessToken || !conversationId) return;

    const wsUrl = process.env.NEXT_PUBLIC_WS_URL || "http://localhost:4000/ws";
    const socket = io(wsUrl, {
      auth: { token: accessToken },
      transports: ["websocket", "polling"],
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      socket.emit("room.join", { conversationId });
    });

    socket.on("message.new", (newMsg: MessageItem) => {
      if (newMsg.conversationId === conversationId) {
        queryClient.setQueryData(
          ["chat-messages", conversationId, accessToken],
          (old: MessageItem[] | undefined) => {
            if (!old) return [newMsg];
            if (old.some((m) => m.id === newMsg.id)) return old;
            return [...old, newMsg];
          },
        );
        setStreamingAiText(null);
      }
    });

    socket.on("ai.token", (data: { conversationId: string; token: string; done: boolean }) => {
      if (data.conversationId === conversationId) {
        if (data.done) {
          setStreamingAiText(null);
        } else {
          setStreamingAiText((prev) => (prev ? prev + data.token : data.token));
        }
      }
    });

    socket.on("typing", (data: { conversationId: string; isTyping: boolean }) => {
      if (data.conversationId === conversationId) {
        setOtherUserTyping(data.isTyping);
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [accessToken, conversationId, queryClient]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messagesQuery.data, streamingAiText, otherUserTyping]);

  // Send Text Message
  const sendMessageMutation = useMutation({
    mutationFn: (bodyText: string) =>
      api.sendMessage(accessToken as string, conversationId, {
        type: "text",
        body: bodyText,
      }),
    onSuccess: (newMsg) => {
      setSendError(null);
      setInputText("");
      queryClient.setQueryData(
        ["chat-messages", conversationId, accessToken],
        (old: MessageItem[] | undefined) => (old ? [...old, newMsg] : [newMsg]),
      );
      // Trigger socket event for others if connected
      socketRef.current?.emit("message.send", {
        conversationId,
        type: "text",
        body: newMsg.body,
      });
    },
    onError: () => setSendError(tChat("sendError")),
  });

  // Message-composer AI tools (FR-AI-11/12): rewrite the draft in place before sending.
  const optimizeMutation = useMutation({
    mutationFn: (text: string) => api.optimizeMessage(accessToken as string, text),
    onSuccess: (res) => setInputText(res.text),
    onError: () => alert(tChat("aiToolError")),
  });

  const translateMutation = useMutation({
    mutationFn: (text: string) => api.translateMessage(accessToken as string, text),
    onSuccess: (res) => setInputText(res.text),
    onError: () => alert(tChat("aiToolError")),
  });

  // Record & Send Voice Message
  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = async () => {
        const audioBlob = new Blob(chunks, { type: "audio/webm" });
        const file = new File([audioBlob], "voice-message.webm", { type: "audio/webm" });

        // Upload to /audio first to get audioId
        try {
          const res = await api.uploadAudio(accessToken as string, file, {
            title: "Voice Message",
          });

          // Post voice message in conversation
          const msg = await api.sendMessage(accessToken as string, conversationId, {
            type: "voice",
            audioId: res.audio.id,
            autoClean,
          });

          queryClient.setQueryData(
            ["chat-messages", conversationId, accessToken],
            (old: MessageItem[] | undefined) => (old ? [...old, msg] : [msg]),
          );

          socketRef.current?.emit("message.send", {
            conversationId,
            type: "voice",
            audioId: res.audio.id,
            autoClean,
          });
        } catch (err) {
          alert(`Failed to send voice message: ${(err as Error).message}`);
        }

        stream.getTracks().forEach((track) => track.stop());
      };

      recorder.start();
      setMediaRecorder(recorder);
      setIsRecording(true);
      setRecordingSeconds(0);
      timerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      alert("Microphone permission was denied or not supported.");
    }
  }

  function stopRecording() {
    if (mediaRecorder && mediaRecorder.state !== "inactive") {
      mediaRecorder.stop();
    }
    setIsRecording(false);
    if (timerRef.current) clearInterval(timerRef.current);
  }

  function handleSendText() {
    const text = inputText.trim();
    if (!text) return;
    setSendError(null);
    sendMessageMutation.mutate(text);
  }

  if (isLoading || !accessToken) {
    return (
      <main className="flex flex-1 items-center justify-center p-4">
        <p className="text-muted-foreground">{t("loading")}</p>
      </main>
    );
  }

  const messages = messagesQuery.data || [];
  const peer = messages.find((m) => m.sender.id !== user?.id)?.sender;

  return (
    <div className="dark min-h-screen bg-[#050303] px-4 py-6 text-on-surface selection:bg-primary-container selection:text-white md:px-8">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-8">
        <AppHeader user={user} />

        <main className="mx-auto flex h-[calc(100vh-140px)] w-full max-w-5xl flex-col gap-6">

      <TerminalPanel
        path={`chat/${peer?.name.toLowerCase().replace(/\s+/g, "-") ?? conversationId}`}
        statusLabel={otherUserTyping ? "TYPING" : "ONLINE"}
        statusTone={otherUserTyping ? "active" : "idle"}
        className="flex flex-1 flex-col overflow-hidden"
      >
      <div className="flex flex-1 flex-col overflow-hidden p-4 gap-3 min-h-0">
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-border pb-2">
          <Link
            href="/chat"
            className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
          >
            ← Back to Inbox
          </Link>
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-primary">
              Tip: Mention @ai to chat with the assistant
            </span>
            <Link href={`/chat/${conversationId}/call`}>
              <Button size="sm" variant="outline" title="Start a video call">
                📞 Call
              </Button>
            </Link>
          </div>
        </div>

        {/* Message Thread */}
        <div className="flex-1 overflow-y-auto space-y-3 pr-2">
          {messagesQuery.isLoading && (
            <div className="space-y-3">
              <Skeleton className="h-10 w-2/3" />
              <Skeleton className="ml-auto h-10 w-1/2" />
              <Skeleton className="h-10 w-3/5" />
            </div>
          )}

          {messagesQuery.isError && (
            <Alert variant="destructive">
              <AlertDescription className="flex items-center justify-between gap-3">
                <span>{t("loadError")}</span>
                <Button variant="outline" size="sm" onClick={() => messagesQuery.refetch()}>
                  {t("retry")}
                </Button>
              </AlertDescription>
            </Alert>
          )}

          {!messagesQuery.isLoading && !messagesQuery.isError && messages.length === 0 && (
            <EmptyState title={tChat("noMessagesYet")} className="p-6" />
          )}

          {messages.map((msg: MessageItem) => {
            const isMine = msg.sender.id === user?.id;
            const isAi = msg.sender.isAi;

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}
              >
                {!isMine && (
                  <span className="text-[10px] text-muted-foreground mb-0.5 px-2 flex items-center gap-1">
                    {msg.sender.name}
                    {isAi && (
                      <span className="rounded bg-primary/20 text-primary font-bold text-[9px] px-1">
                        AI
                      </span>
                    )}
                  </span>
                )}
                <div
                  className={`rounded-2xl px-4 py-2 text-xs sm:text-sm leading-relaxed max-w-[85%] ${
                    isMine
                      ? "bg-primary text-primary-foreground font-medium"
                      : isAi
                      ? "bg-primary/10 border border-primary/20 text-foreground whitespace-pre-line"
                      : "bg-muted text-foreground border"
                  }`}
                >
                  {msg.type === "voice" && msg.audio ? (
                    <VoiceMessagePlayer
                      audioId={msg.audio.id}
                      accessToken={accessToken}
                      isEnhanced={Boolean(msg.audio.enhancedWavKey || msg.audio.enhancedMp3Key)}
                    />
                  ) : (
                    <div>{isAi ? <FormattedText text={msg.body ?? ""} /> : <p className="whitespace-pre-wrap">{msg.body}</p>}</div>
                  )}
                </div>
                <span className="text-[9px] text-muted-foreground mt-0.5 px-2">
                  {new Date(msg.createdAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
            );
          })}

          {/* Streaming AI Bot response */}
          {streamingAiText && (
            <div className="flex flex-col items-start">
              <span className="text-[10px] text-primary font-bold mb-0.5 px-2">Kotha AI</span>
              <div className="rounded-2xl bg-primary/10 border border-primary/20 px-4 py-2.5 text-xs sm:text-sm text-foreground max-w-[85%]">
                <FormattedText text={streamingAiText} />
                <span className="inline-block w-1.5 h-3.5 bg-primary ml-1 animate-pulse" />
              </div>
            </div>
          )}

          {/* Typing indicator */}
          {otherUserTyping && (
            <div className="text-[11px] text-muted-foreground italic px-2">
              Typing...
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input & Voice Controls */}
        <div className="border-t pt-3 flex flex-col gap-2">
          {sendError && (
            <Alert variant="destructive">
              <AlertDescription>{sendError}</AlertDescription>
            </Alert>
          )}
          {isRecording ? (
            <div className="flex items-center justify-between rounded-lg bg-red-500/10 border border-red-500/30 p-2.5 px-4 text-xs text-red-600 dark:text-red-400">
              <div className="flex items-center gap-2 font-mono">
                <span className="h-2 w-2 rounded-full bg-red-600 animate-ping" />
                <span>Recording voice: {recordingSeconds}s</span>
              </div>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-[11px] cursor-pointer text-foreground">
                  <input
                    type="checkbox"
                    checked={autoClean}
                    onChange={(e) => setAutoClean(e.target.checked)}
                    className="rounded"
                  />
                  <span>Auto-clean noise</span>
                </label>
                <Button size="sm" variant="destructive" onClick={stopRecording}>
                  Stop & Send
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={inputText}
                onChange={(e) => {
                  setInputText(e.target.value);
                  socketRef.current?.emit("typing", {
                    conversationId,
                    isTyping: e.target.value.length > 0,
                  });
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSendText();
                }}
                placeholder="Type a message or @ai to chat with AI..."
                className="flex-1 rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              />
              <Button
                size="sm"
                variant="outline"
                onClick={() => optimizeMutation.mutate(inputText.trim())}
                disabled={!inputText.trim() || optimizeMutation.isPending || translateMutation.isPending}
                title={tChat("optimizeTitle")}
              >
                ✨
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => translateMutation.mutate(inputText.trim())}
                disabled={!inputText.trim() || optimizeMutation.isPending || translateMutation.isPending}
                title={tChat("translateTitle")}
              >
                🇬🇧
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={startRecording}
                title="Record Voice Message"
              >
                🎙️
              </Button>
              <Button
                size="sm"
                onClick={handleSendText}
                disabled={!inputText.trim() || sendMessageMutation.isPending}
              >
                Send
              </Button>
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
