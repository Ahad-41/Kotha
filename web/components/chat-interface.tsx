"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";
import { AppHeader } from "@/components/app-header";
import { FormattedText } from "@/components/formatted-text";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthBootstrap } from "@/hooks/use-auth-bootstrap";
import { api, ApiError, type ConversationItem, type MessageItem, type UserSearchResult } from "@/lib/api";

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
    return <span className="text-xs text-zinc-400">Loading audio...</span>;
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

export function ChatInterface({ initialConversationId }: { initialConversationId?: string | null }) {
  const t = useTranslations("common");
  const tChat = useTranslations("chat");
  const router = useRouter();
  const queryClient = useQueryClient();
  const { accessToken, user, isLoading } = useAuthBootstrap();

  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    initialConversationId ?? null,
  );
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState<number>(300);
  const [isDraggingSidebar, setIsDraggingSidebar] = useState<boolean>(false);
  const isResizingRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const [filterQuery, setFilterQuery] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // Active chat state
  const [inputText, setInputText] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [mediaRecorder, setMediaRecorder] = useState<MediaRecorder | null>(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [autoClean, setAutoClean] = useState(true);
  const [streamingAiText, setStreamingAiText] = useState<string | null>(null);
  const [otherUserTyping, setOtherUserTyping] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const userScrolledUpRef = useRef<boolean>(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Restore sidebar width
  useEffect(() => {
    try {
      const saved = localStorage.getItem("kotha_chat_sidebar_width");
      if (saved) {
        const parsed = parseInt(saved, 10);
        if (!isNaN(parsed) && parsed >= 240 && parsed <= 480) {
          setSidebarWidth(parsed);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  // Drag resizing for sidebar
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizingRef.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const newWidth = Math.min(Math.max(e.clientX - rect.left, 240), 480);
      setSidebarWidth(newWidth);
    };

    const handleMouseUp = () => {
      if (isResizingRef.current) {
        isResizingRef.current = false;
        setIsDraggingSidebar(false);
        document.body.style.cursor = "default";
        document.body.style.userSelect = "auto";
        setSidebarWidth((current) => {
          try {
            localStorage.setItem("kotha_chat_sidebar_width", current.toString());
          } catch {
            // ignore
          }
          return current;
        });
      }
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, []);

  useEffect(() => {
    if (!isLoading && !accessToken) {
      router.replace("/login");
    }
  }, [isLoading, accessToken, router]);

  // Conversations query
  const conversationsQuery = useQuery({
    queryKey: ["conversations", accessToken],
    queryFn: () => api.getConversations(accessToken as string),
    enabled: Boolean(accessToken),
  });

  // Messages query for active conversation
  const messagesQuery = useQuery({
    queryKey: ["chat-messages", activeConversationId, accessToken],
    queryFn: () => api.getMessages(accessToken as string, activeConversationId as string),
    enabled: Boolean(accessToken && activeConversationId),
  });

  // User search for New Chat modal
  const searchUsersQuery = useQuery({
    queryKey: ["search-users", accessToken, searchQuery],
    queryFn: () => api.searchUsers(accessToken as string, searchQuery),
    enabled: Boolean(accessToken && searchQuery.trim().length > 0),
  });

  const createConversationMutation = useMutation({
    mutationFn: (targetUserId: string) =>
      api.createConversation(accessToken as string, {
        type: "direct",
        memberIds: [targetUserId],
      }),
    onSuccess: (newConv) => {
      setIsModalOpen(false);
      setSearchQuery("");
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      setActiveConversationId(newConv.id);
      window.history.pushState(null, "", `/chat/${newConv.id}`);
    },
    onError: (err) => {
      alert(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    },
  });

  // Socket setup
  useEffect(() => {
    if (!accessToken) return;

    const wsUrl = process.env.NEXT_PUBLIC_WS_URL || "http://localhost:4000/ws";
    const socket = io(wsUrl, {
      auth: { token: accessToken },
      transports: ["websocket", "polling"],
    });
    socketRef.current = socket;

    socket.on("conversation.update", () => {
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
    });

    socket.on("message.new", (newMsg: MessageItem) => {
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      if (newMsg.conversationId === activeConversationId) {
        queryClient.setQueryData(
          ["chat-messages", activeConversationId, accessToken],
          (old: MessageItem[] | undefined) => {
            if (!old) return [newMsg];
            if (old.some((m) => m.id === newMsg.id)) return old;
            return [...old, newMsg];
          },
        );
        setStreamingAiText(null);
      }
    });

    if (activeConversationId) {
      socket.emit("room.join", { conversationId: activeConversationId });
    }

    socket.on("ai.token", (data: { conversationId: string; token: string; done: boolean }) => {
      if (data.conversationId === activeConversationId) {
        if (data.done) {
          setStreamingAiText(null);
        } else {
          setStreamingAiText((prev) => (prev ? prev + data.token : data.token));
        }
      }
    });

    socket.on("typing", (data: { conversationId: string; isTyping: boolean }) => {
      if (data.conversationId === activeConversationId) {
        setOtherUserTyping(data.isTyping);
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [accessToken, activeConversationId, queryClient]);

  // Auto-scroll when new messages arrive
  useEffect(() => {
    if (!userScrolledUpRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: streamingAiText ? "auto" : "smooth" });
    }
  }, [messagesQuery.data, streamingAiText, otherUserTyping]);

  function handleScroll() {
    if (!scrollContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current;
    const isNearBottom = scrollHeight - scrollTop - clientHeight < 80;
    userScrolledUpRef.current = !isNearBottom;
  }

  // Auto-select first conversation if none selected on desktop
  useEffect(() => {
    if (!activeConversationId && conversationsQuery.data && conversationsQuery.data.length > 0) {
      if (typeof window !== "undefined" && window.innerWidth >= 768) {
        const first = conversationsQuery.data[0];
        setActiveConversationId(first.id);
        window.history.replaceState(null, "", `/chat/${first.id}`);
      }
    }
  }, [activeConversationId, conversationsQuery.data]);

  const allConversations = conversationsQuery.data || [];
  const filteredConversations = useMemo(() => {
    if (!filterQuery.trim()) return allConversations;
    return allConversations.filter((conv) => {
      const otherMember = conv.members.find((m) => m.id !== user?.id) || conv.members[0];
      const name = conv.title || otherMember?.name || otherMember?.email || "";
      return name.toLowerCase().includes(filterQuery.toLowerCase());
    });
  }, [allConversations, filterQuery, user?.id]);

  const activeConversation = useMemo(
    () => allConversations.find((c) => c.id === activeConversationId),
    [allConversations, activeConversationId],
  );

  const peer = useMemo(() => {
    if (!activeConversation) return null;
    return activeConversation.members.find((m) => m.id !== user?.id) || activeConversation.members[0];
  }, [activeConversation, user?.id]);

  const messages = messagesQuery.data || [];

  // Sending message
  const sendMessageMutation = useMutation({
    mutationFn: (bodyText: string) => {
      userScrolledUpRef.current = false;
      return api.sendMessage(accessToken as string, activeConversationId as string, {
        type: "text",
        body: bodyText,
      });
    },
    onSuccess: (newMsg) => {
      setSendError(null);
      setInputText("");
      queryClient.setQueryData(
        ["chat-messages", activeConversationId, accessToken],
        (old: MessageItem[] | undefined) => (old ? [...old, newMsg] : [newMsg]),
      );
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
    onError: () => setSendError(tChat("sendError")),
  });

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

  async function handleSend() {
    if (!inputText.trim() || !activeConversationId || sendMessageMutation.isPending) return;
    sendMessageMutation.mutate(inputText.trim());
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  // Voice recording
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

        try {
          const res = await api.uploadAudio(accessToken as string, file, {
            title: "Voice Message",
          });

          const msg = await api.sendMessage(accessToken as string, activeConversationId as string, {
            type: "voice",
            audioId: res.audio.id,
            autoClean,
          });

          queryClient.setQueryData(
            ["chat-messages", activeConversationId, accessToken],
            (old: MessageItem[] | undefined) => (old ? [...old, msg] : [msg]),
          );
          queryClient.invalidateQueries({ queryKey: ["conversations"] });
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
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  function handleSelectConversation(convId: string) {
    setActiveConversationId(convId);
    window.history.pushState(null, "", `/chat/${convId}`);
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setSidebarOpen(false);
    }
  }

  if (isLoading || !accessToken) {
    return (
      <main className="flex flex-1 items-center justify-center p-4">
        <p className="text-muted-foreground">{t("loading")}</p>
      </main>
    );
  }

  return (
    <div className="dark h-screen overflow-hidden flex flex-col bg-[#050303] text-on-surface selection:bg-primary-container selection:text-white">
      {/* Top Application Navigation */}
      <div className="shrink-0 px-3 pt-3 md:px-6">
        <AppHeader user={user} />
      </div>

      {/* Main Split Chat Canvas */}
      <div className="flex-1 flex min-h-0 px-3 py-3 md:px-6">
        <div
          ref={containerRef}
          className="flex flex-1 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0c0808]/90 backdrop-blur-xl shadow-2xl relative"
        >
          {/* Left Sidebar: Conversations List */}
          <aside
            style={{ width: sidebarOpen ? `${sidebarWidth}px` : "0px" }}
            className={`relative border-r border-white/[0.06] bg-black/40 flex flex-col shrink-0 h-full ${
              isDraggingSidebar ? "" : "transition-all duration-200 ease-out"
            } ${
              sidebarOpen
                ? ""
                : "w-0 -translate-x-full md:w-0 md:translate-x-0 overflow-hidden border-none"
            }`}
          >
            {/* Sidebar Top: New Chat + Collapse */}
            <div className="p-3 border-b border-white/[0.06] flex items-center justify-between gap-2 shrink-0">
              <Button
                onClick={() => setIsModalOpen(true)}
                className="flex-1 justify-start gap-2 rounded-xl bg-white/[0.08] text-white hover:bg-white/[0.14] text-xs font-semibold h-9 shadow-sm"
              >
                <span className="text-base leading-none font-light">+</span>
                <span>New Chat</span>
              </Button>

              <button
                onClick={() => setSidebarOpen(false)}
                className="rounded-xl p-2 text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors shrink-0"
                title="Collapse sidebar"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
                </svg>
              </button>
            </div>

            {/* Filter Search Input */}
            <div className="p-3 pb-2 shrink-0">
              <div className="relative">
                <input
                  type="text"
                  value={filterQuery}
                  onChange={(e) => setFilterQuery(e.target.value)}
                  placeholder="Search chats..."
                  className="h-8 w-full rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-white placeholder:text-zinc-500 focus:border-primary focus:outline-none"
                />
                {filterQuery && (
                  <button
                    onClick={() => setFilterQuery("")}
                    className="absolute right-2.5 top-2 text-xs text-zinc-500 hover:text-white"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>

            {/* Conversations Scrollable List */}
            <div className="flex-1 overflow-y-auto px-2 space-y-1 min-h-0">
              {conversationsQuery.isLoading && (
                <div className="space-y-2 p-2">
                  <Skeleton className="h-14 w-full rounded-xl bg-white/[0.04]" />
                  <Skeleton className="h-14 w-full rounded-xl bg-white/[0.04]" />
                  <Skeleton className="h-14 w-full rounded-xl bg-white/[0.04]" />
                </div>
              )}

              {filteredConversations.length === 0 && !conversationsQuery.isLoading && (
                <div className="p-6 text-center">
                  <p className="text-xs text-zinc-500">
                    {filterQuery ? "No matches found" : "No conversations yet"}
                  </p>
                </div>
              )}

              {filteredConversations.map((conv) => {
                const other = conv.members.find((m) => m.id !== user?.id) || conv.members[0];
                const title = conv.title || other?.name || other?.email || "Chat";
                const isSelected = conv.id === activeConversationId;

                return (
                  <button
                    key={conv.id}
                    onClick={() => handleSelectConversation(conv.id)}
                    className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-left transition-all ${
                      isSelected
                        ? "bg-white/[0.08] text-white border-white/10 shadow-sm"
                        : "border-transparent hover:bg-white/[0.03] text-zinc-300 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/20 text-primary font-semibold text-xs border border-primary/30">
                        {other?.isAi ? "🤖" : title.charAt(0).toUpperCase()}
                        <span className="absolute bottom-0 right-0 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-[#0c0808]" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate flex items-center gap-1.5">
                          <span>{title}</span>
                          {other?.isAi && (
                            <span className="rounded bg-primary/20 text-[9px] text-primary px-1 font-mono">
                              AI
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                          {conv.lastMessage
                            ? conv.lastMessage.type === "voice"
                              ? "🎙️ Voice message"
                              : conv.lastMessage.body
                            : "New chat"}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0 ml-2">
                      <span className="text-[10px] text-zinc-500 font-mono">
                        {conv.lastMessage
                          ? new Date(conv.lastMessage.createdAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : ""}
                      </span>
                      {conv.unreadCount > 0 && (
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[9px] font-bold text-white">
                          {conv.unreadCount}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Draggable Resizer Handle */}
          {sidebarOpen && (
            <div
              onMouseDown={(e) => {
                e.preventDefault();
                isResizingRef.current = true;
                setIsDraggingSidebar(true);
                document.body.style.cursor = "col-resize";
                document.body.style.userSelect = "none";
              }}
              className="group relative hidden md:flex items-center justify-center w-1.5 cursor-col-resize hover:bg-primary/40 active:bg-primary transition-colors z-20 shrink-0"
              title="Drag to resize sidebar"
            >
              <div className="w-0.5 h-6 rounded-full bg-white/20 group-hover:bg-primary" />
            </div>
          )}

          {/* Right Main Chat Thread Area */}
          <div className="flex-1 flex flex-col min-w-0 bg-transparent h-full">
            {activeConversation ? (
              <>
                {/* Active Chat Top Header */}
                <div className="flex h-12 shrink-0 items-center justify-between border-b border-white/[0.06] px-4 bg-white/[0.02]">
                  <div className="flex items-center gap-3 min-w-0">
                    {!sidebarOpen && (
                      <button
                        onClick={() => setSidebarOpen(true)}
                        className="rounded-xl p-1.5 text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors"
                        title="Open sidebar"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 5l7 7-7 7M5 5l7 7-7 7" />
                        </svg>
                      </button>
                    )}

                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/20 text-primary font-semibold text-xs border border-primary/30 shrink-0">
                        {peer?.name?.charAt(0).toUpperCase() ?? "C"}
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-xs sm:text-sm font-semibold text-white leading-tight truncate">
                          {peer?.name ?? "Conversation"}
                        </h2>
                        <div className="flex items-center gap-1.5 text-[10px] text-zinc-400">
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              otherUserTyping ? "bg-primary animate-pulse" : "bg-emerald-500"
                            }`}
                          />
                          <span>{otherUserTyping ? "typing..." : "Active"}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="hidden sm:inline-block text-[10px] font-mono text-zinc-400 bg-white/[0.04] px-2 py-0.5 rounded-full border border-white/[0.06]">
                      Tip: @ai for assistant
                    </span>
                    <Link href={`/chat/${activeConversationId}/call`}>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 px-2.5 text-xs rounded-xl border-white/10 hover:bg-white/[0.06]"
                      >
                        📞 Call
                      </Button>
                    </Link>
                  </div>
                </div>

                {/* Message Scroll Viewport */}
                <div
                  ref={scrollContainerRef}
                  onScroll={handleScroll}
                  className="flex-1 overflow-y-auto p-4 space-y-3 min-h-0"
                >
                  {messagesQuery.isLoading && (
                    <div className="space-y-3">
                      <Skeleton className="h-10 w-2/3 rounded-xl bg-white/[0.04]" />
                      <Skeleton className="ml-auto h-10 w-1/2 rounded-xl bg-white/[0.04]" />
                      <Skeleton className="h-10 w-3/5 rounded-xl bg-white/[0.04]" />
                    </div>
                  )}

                  {messagesQuery.isError && (
                    <Alert variant="destructive">
                      <AlertDescription className="flex items-center justify-between gap-3 text-xs">
                        <span>{t("loadError")}</span>
                        <Button variant="outline" size="sm" onClick={() => messagesQuery.refetch()}>
                          {t("retry")}
                        </Button>
                      </AlertDescription>
                    </Alert>
                  )}

                  {!messagesQuery.isLoading && !messagesQuery.isError && messages.length === 0 && (
                    <div className="flex flex-1 flex-col items-center justify-center py-16 text-center">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/[0.04] text-xl mb-3 border border-white/[0.08]">
                        💬
                      </div>
                      <p className="text-xs font-semibold text-white">No messages in this chat yet</p>
                      <p className="text-[11px] text-zinc-400 mt-0.5">Send a message below to start the conversation.</p>
                    </div>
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
                          <span className="text-[10px] text-zinc-500 mb-1 px-1 flex items-center gap-1">
                            {msg.sender.name}
                            {isAi && (
                              <span className="text-[9px] bg-primary/20 text-primary px-1 rounded font-mono">
                                AI
                              </span>
                            )}
                          </span>
                        )}

                        <div
                          className={`max-w-[85%] sm:max-w-[75%] rounded-2xl p-3 text-xs leading-relaxed shadow-md ${
                            isMine
                              ? "bg-primary text-white rounded-br-xs"
                              : "border border-white/[0.08] bg-[#161214] text-zinc-200 rounded-bl-xs"
                          }`}
                        >
                          {msg.type === "voice" && msg.audio ? (
                            <VoiceMessagePlayer
                              audioId={msg.audio.id}
                              accessToken={accessToken as string}
                              isEnhanced={Boolean(msg.audio.enhancedMp3Key || msg.audio.enhancedWavKey)}
                            />
                          ) : (
                            <FormattedText
                              text={msg.body ?? ""}
                              className={isMine ? "text-white" : "text-zinc-200"}
                            />
                          )}

                          <div
                            className={`mt-1 text-[9px] font-mono flex items-center justify-end gap-1 ${
                              isMine ? "text-white/70" : "text-zinc-500"
                            }`}
                          >
                            <span>
                              {new Date(msg.createdAt).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {/* AI Streaming Response */}
                  {streamingAiText && (
                    <div className="flex flex-col items-start">
                      <span className="text-[10px] text-primary mb-1 px-1 flex items-center gap-1 font-mono">
                        🤖 AI Assistant
                      </span>
                      <div className="max-w-[85%] rounded-2xl p-3 text-xs border border-primary/30 bg-primary/10 text-white rounded-bl-xs">
                        <FormattedText text={streamingAiText} className="text-white" />
                      </div>
                    </div>
                  )}

                  <div ref={messagesEndRef} />
                </div>

                {/* Bottom Input Composer */}
                <div className="border-t border-white/[0.06] p-3 bg-white/[0.01]">
                  {sendError && (
                    <p className="text-xs text-rose-400 mb-2">{sendError}</p>
                  )}

                  {/* AI Draft Tools Bar */}
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!inputText.trim() || optimizeMutation.isPending}
                        onClick={() => optimizeMutation.mutate(inputText.trim())}
                        className="rounded-lg bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors border border-white/[0.06]"
                        title="AI Rewrite"
                      >
                        ✨ Rewrite
                      </button>
                      <button
                        type="button"
                        disabled={!inputText.trim() || translateMutation.isPending}
                        onClick={() => translateMutation.mutate(inputText.trim())}
                        className="rounded-lg bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors border border-white/[0.06]"
                        title="AI Translate"
                      >
                        🌐 Translate
                      </button>
                    </div>

                    <label className="flex items-center gap-1.5 text-[10px] text-zinc-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoClean}
                        onChange={(e) => setAutoClean(e.target.checked)}
                        className="rounded bg-black/40 border-white/20 text-primary accent-primary"
                      />
                      <span>Auto-clean audio</span>
                    </label>
                  </div>

                  <div className="flex items-end gap-2">
                    {/* Voice Recording Button */}
                    {!isRecording ? (
                      <button
                        type="button"
                        onClick={startRecording}
                        className="h-10 w-10 shrink-0 flex items-center justify-center rounded-xl border border-white/10 bg-black/40 text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors"
                        title="Record voice message"
                      >
                        🎙️
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={stopRecording}
                        className="h-10 px-3 shrink-0 flex items-center gap-2 rounded-xl bg-rose-600 text-white text-xs font-semibold shadow-lg animate-pulse"
                      >
                        <span className="h-2 w-2 rounded-full bg-white" />
                        <span>{recordingSeconds}s Stop</span>
                      </button>
                    )}

                    {/* Textarea Input */}
                    <textarea
                      ref={textareaRef}
                      value={inputText}
                      onChange={(e) => setInputText(e.target.value)}
                      onKeyDown={handleKeyDown}
                      placeholder={
                        isRecording ? "Recording voice message..." : "Type a message... (@ai for AI help)"
                      }
                      disabled={isRecording}
                      rows={1}
                      className="flex-1 max-h-28 min-h-[40px] resize-none rounded-xl border border-white/10 bg-black/40 px-3 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-primary focus:outline-none"
                    />

                    {/* Send Button */}
                    <Button
                      onClick={handleSend}
                      disabled={!inputText.trim() || sendMessageMutation.isPending || isRecording}
                      className="h-10 px-3.5 rounded-xl text-xs font-semibold shrink-0"
                    >
                      {sendMessageMutation.isPending ? "..." : "Send"}
                    </Button>
                  </div>
                </div>
              </>
            ) : (
              /* No Active Chat Selected Placeholder */
              <div className="flex flex-1 flex-col items-center justify-center py-20 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-3xl bg-white/[0.04] text-2xl mb-3 border border-white/[0.08]">
                  💬
                </div>
                <h3 className="text-sm font-semibold text-white">Select a conversation</h3>
                <p className="text-xs text-zinc-400 mt-1 mb-4 max-w-xs">
                  Choose a chat from the sidebar or start a new direct message.
                </p>
                <Button size="sm" onClick={() => setIsModalOpen(true)} className="rounded-xl text-xs">
                  + Start New Chat
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* New Chat Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0c0808] p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
              <h3 className="text-sm font-semibold text-white">Start New Conversation</h3>
              <button
                onClick={() => {
                  setIsModalOpen(false);
                  setSearchQuery("");
                }}
                className="rounded-lg p-1 text-xs text-zinc-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search user by name or email..."
                autoFocus
                className="h-10 w-full rounded-xl border border-white/10 bg-black/40 px-3 text-xs text-white placeholder:text-zinc-500 focus:border-primary focus:outline-none"
              />

              <div className="max-h-60 overflow-y-auto space-y-1">
                {searchUsersQuery.isLoading && (
                  <div className="space-y-2 py-2">
                    <Skeleton className="h-10 w-full rounded-xl bg-white/[0.04]" />
                    <Skeleton className="h-10 w-full rounded-xl bg-white/[0.04]" />
                  </div>
                )}

                {searchQuery.trim() && searchUsersQuery.data?.length === 0 && !searchUsersQuery.isLoading && (
                  <p className="text-xs text-zinc-500 text-center py-4">No users found</p>
                )}

                {searchUsersQuery.data?.map((targetUser: UserSearchResult) => (
                  <button
                    key={targetUser.id}
                    onClick={() => createConversationMutation.mutate(targetUser.id)}
                    disabled={createConversationMutation.isPending}
                    className="w-full flex items-center justify-between p-2.5 rounded-xl border border-transparent hover:border-white/10 hover:bg-white/[0.04] transition-all text-left"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/20 text-primary font-semibold text-xs border border-primary/30">
                        {targetUser.name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-white">{targetUser.name}</p>
                        <p className="text-[11px] text-zinc-400">{targetUser.email}</p>
                      </div>
                    </div>
                    <span className="text-xs text-primary font-semibold">Chat →</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
