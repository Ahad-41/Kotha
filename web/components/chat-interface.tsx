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
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthBootstrap } from "@/hooks/use-auth-bootstrap";
import { api, ApiError, type FriendItem, type MessageItem, type UserSearchResult } from "@/lib/api";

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
    <div className="flex flex-col gap-1 w-full max-w-[240px]">
      <audio controls src={audioSrc} className="h-8 w-full max-w-[240px]" />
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
  const [isMobile, setIsMobile] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    if (typeof window === "undefined") return 300;
    try {
      const saved = localStorage.getItem("kotha_chat_sidebar_width");
      if (saved) {
        const parsed = parseInt(saved, 10);
        if (!isNaN(parsed) && parsed >= 240 && parsed <= 480) {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return 300;
  });
  const [isDraggingSidebar, setIsDraggingSidebar] = useState<boolean>(false);
  const isResizingRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function checkMobile() {
      setIsMobile(window.innerWidth < 768);
    }
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  const [filterQuery, setFilterQuery] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [sidebarTab, setSidebarTab] = useState<"chats" | "friends">("chats");
  const [connectionFeedback, setConnectionFeedback] = useState<string | null>(null);

  // Rename conversation state
  const [isRenameOpen, setIsRenameOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Confirmation modal states
  const [deleteConfirmConvId, setDeleteConfirmConvId] = useState<string | null>(null);
  const [unfriendTarget, setUnfriendTarget] = useState<FriendItem | null>(null);
  const [alertInfo, setAlertInfo] = useState<{
    title: string;
    description: string;
    variant?: "danger" | "warning" | "primary";
  } | null>(null);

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
  const isSendingRef = useRef<boolean>(false);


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

  // Friends query
  const friendsQuery = useQuery({
    queryKey: ["friends", accessToken],
    queryFn: () => api.getFriends(accessToken as string),
    enabled: Boolean(accessToken),
  });

  // Connection requests query
  const requestsQuery = useQuery({
    queryKey: ["connection-requests", accessToken],
    queryFn: () => api.getConnectionRequests(accessToken as string),
    enabled: Boolean(accessToken),
  });

  const sendConnectionMutation = useMutation({
    mutationFn: (receiverId: string) => api.sendConnectionRequest(accessToken as string, receiverId),
    onSuccess: () => {
      setConnectionFeedback(tChat("requestSuccess"));
      queryClient.invalidateQueries({ queryKey: ["connection-requests"] });
      queryClient.invalidateQueries({ queryKey: ["search-users"] });
      setTimeout(() => setConnectionFeedback(null), 3000);
    },
    onError: (err) => {
      setAlertInfo({
        title: "Connection Request",
        description: err instanceof ApiError ? err.message : "Failed to send connection request",
        variant: "warning",
      });
    },
  });

  const acceptRequestMutation = useMutation({
    mutationFn: (requestId: string) => api.acceptConnectionRequest(accessToken as string, requestId),
    onSuccess: () => {
      setConnectionFeedback(tChat("acceptSuccess"));
      queryClient.invalidateQueries({ queryKey: ["friends"] });
      queryClient.invalidateQueries({ queryKey: ["connection-requests"] });
      queryClient.invalidateQueries({ queryKey: ["search-users"] });
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      setTimeout(() => setConnectionFeedback(null), 3000);
    },
  });

  const rejectRequestMutation = useMutation({
    mutationFn: (requestId: string) => api.rejectConnectionRequest(accessToken as string, requestId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["connection-requests"] });
      queryClient.invalidateQueries({ queryKey: ["search-users"] });
    },
  });

  const cancelRequestMutation = useMutation({
    mutationFn: (requestId: string) => api.cancelConnectionRequest(accessToken as string, requestId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["connection-requests"] });
      queryClient.invalidateQueries({ queryKey: ["search-users"] });
    },
  });

  const removeFriendMutation = useMutation({
    mutationFn: (friendId: string) => api.removeFriend(accessToken as string, friendId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["friends"] });
      queryClient.invalidateQueries({ queryKey: ["search-users"] });
    },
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
      setAlertInfo({
        title: "Conversation Error",
        description: err instanceof ApiError ? err.message : "Something went wrong. Please try again.",
        variant: "warning",
      });
    },
  });

  const deleteConversationMutation = useMutation({
    mutationFn: (convId: string) => api.deleteConversation(accessToken as string, convId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      setActiveConversationId(null);
      window.history.pushState(null, "", "/chat");
    },
  });

  const renameConversationMutation = useMutation({
    mutationFn: ({ convId, title }: { convId: string; title: string }) =>
      api.renameConversation(accessToken as string, convId, title),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      setIsRenameOpen(false);
    },
  });

  const suggestTitleMutation = useMutation({
    mutationFn: (convId: string) => api.suggestTitle(accessToken as string, convId),
    onSuccess: (data) => setNewTitle(data.title),
  });

  // Mark conversation messages read when active conversation changes
  useEffect(() => {
    if (activeConversationId && accessToken) {
      api.markRead(accessToken, activeConversationId).catch(() => {});
    }
  }, [activeConversationId, accessToken, messagesQuery.data]);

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

    socket.on("connection.request", () => {
      queryClient.invalidateQueries({ queryKey: ["connection-requests"] });
      queryClient.invalidateQueries({ queryKey: ["search-users"] });
    });

    socket.on("connection.accepted", () => {
      queryClient.invalidateQueries({ queryKey: ["friends"] });
      queryClient.invalidateQueries({ queryKey: ["connection-requests"] });
      queryClient.invalidateQueries({ queryKey: ["search-users"] });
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
        const timer = setTimeout(() => {
          setActiveConversationId(first.id);
          window.history.replaceState(null, "", `/chat/${first.id}`);
        }, 0);
        return () => clearTimeout(timer);
      }
    }
  }, [activeConversationId, conversationsQuery.data]);

  const allConversations = useMemo(
    () => conversationsQuery.data || [],
    [conversationsQuery.data],
  );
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

  const messages = useMemo(() => {
    const raw = messagesQuery.data || [];
    const seen = new Set<string>();
    return raw.filter((m) => {
      if (!m?.id || seen.has(m.id)) return false;
      seen.add(m.id);
      return true;
    });
  }, [messagesQuery.data]);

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
      queryClient.setQueryData(
        ["chat-messages", activeConversationId, accessToken],
        (old: MessageItem[] | undefined) => {
          if (!old) return [newMsg];
          if (old.some((m) => m.id === newMsg.id)) return old;
          return [...old, newMsg];
        },
      );
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
    onError: () => setSendError(tChat("sendError")),
  });

  const optimizeMutation = useMutation({
    mutationFn: (text: string) => api.optimizeMessage(accessToken as string, text),
    onSuccess: (res) => setInputText(res.text),
    onError: () =>
      setAlertInfo({
        title: "AI Message Optimizer",
        description: tChat("aiToolError"),
        variant: "warning",
      }),
  });

  const translateMutation = useMutation({
    mutationFn: (text: string) => api.translateMessage(accessToken as string, text),
    onSuccess: (res) => setInputText(res.text),
    onError: () =>
      setAlertInfo({
        title: "AI Translator",
        description: tChat("aiToolError"),
        variant: "warning",
      }),
  });

  async function handleSend() {
    const text = inputText.trim();
    if (!text || !activeConversationId || sendMessageMutation.isPending || isSendingRef.current) return;

    isSendingRef.current = true;
    setInputText("");

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    if (socketRef.current && activeConversationId) {
      socketRef.current.emit("typing", {
        conversationId: activeConversationId,
        isTyping: false,
      });
    }

    sendMessageMutation.mutate(text, {
      onError: () => {
        setInputText(text);
      },
      onSettled: () => {
        isSendingRef.current = false;
      },
    });
  }

  function handleInputChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setInputText(e.target.value);

    if (socketRef.current && activeConversationId) {
      socketRef.current.emit("typing", {
        conversationId: activeConversationId,
        isTyping: true,
      });

      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        if (socketRef.current && activeConversationId) {
          socketRef.current.emit("typing", {
            conversationId: activeConversationId,
            isTyping: false,
          });
        }
      }, 2000);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      if (e.nativeEvent.isComposing) return;
      e.preventDefault();
      void handleSend();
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
            (old: MessageItem[] | undefined) => {
              if (!old) return [msg];
              if (old.some((m) => m.id === msg.id)) return old;
              return [...old, msg];
            },
          );
          queryClient.invalidateQueries({ queryKey: ["conversations"] });
        } catch (err) {
          setAlertInfo({
            title: "Voice Message",
            description: `Failed to send voice message: ${(err as Error).message}`,
            variant: "warning",
          });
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
      setAlertInfo({
        title: "Microphone Access",
        description: "Microphone permission was denied or not supported.",
        variant: "warning",
      });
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
    if (isMobile) {
      setSidebarOpen(false);
    }
  }

  function handleBackToList() {
    setActiveConversationId(null);
    window.history.pushState(null, "", "/chat");
  }

  if (isLoading || !accessToken) {
    return (
      <main className="flex flex-1 items-center justify-center p-4">
        <p className="text-muted-foreground">{t("loading")}</p>
      </main>
    );
  }

  return (
    <div className="h-[100dvh] overflow-hidden flex flex-col bg-background text-on-surface selection:bg-primary-container selection:text-white transition-colors duration-300">
      {/* Top Application Navigation */}
      <div className="shrink-0 px-3 pt-3 md:px-6 relative z-40">
        <AppHeader user={user} />
      </div>

      {/* Main Split Chat Canvas */}
      <div className="flex-1 flex min-h-0 px-2.5 py-2.5 sm:px-3 sm:py-3 md:px-6">
        <div
          ref={containerRef}
          className="flex flex-1 overflow-hidden rounded-2xl border border-border bg-card/85 dark:bg-[#0c0808]/90 backdrop-blur-xl shadow-2xl relative"
        >
          {/* Left Sidebar: Conversations List */}
          <aside
            style={
              isMobile
                ? { width: activeConversationId ? "0px" : "100%" }
                : { width: sidebarOpen ? `${sidebarWidth}px` : "0px" }
            }
            className={`relative border-r border-border bg-surface-container-low/60 flex flex-col shrink-0 h-full ${
              isDraggingSidebar ? "" : "transition-all duration-200 ease-out"
            } ${
              isMobile
                ? activeConversationId
                  ? "hidden"
                  : "w-full"
                : sidebarOpen
                ? ""
                : "w-0 -translate-x-full md:w-0 md:translate-x-0 overflow-hidden border-none"
            }`}
          >
            {/* Sidebar Top: New Chat + Collapse */}
            <div className="p-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
              <Button
                onClick={() => {
                  setIsModalOpen(true);
                  setConnectionFeedback(null);
                }}
                className="flex-1 justify-start gap-2 rounded-xl bg-primary/10 text-primary dark:bg-white/[0.08] dark:text-white hover:bg-primary/20 dark:hover:bg-white/[0.14] text-xs font-semibold h-9 shadow-sm"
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

            {/* Sidebar Tab Switcher: Chats vs Friends */}
            <div className="px-3 pt-2.5 pb-1 flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => setSidebarTab("chats")}
                className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold transition-all ${
                  sidebarTab === "chats"
                    ? "bg-white/[0.1] text-white shadow-sm"
                    : "text-zinc-400 hover:text-white hover:bg-white/[0.04]"
                }`}
              >
                {tChat("tabChats")}
              </button>
              <button
                onClick={() => setSidebarTab("friends")}
                className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
                  sidebarTab === "friends"
                    ? "bg-white/[0.1] text-white shadow-sm"
                    : "text-zinc-400 hover:text-white hover:bg-white/[0.04]"
                }`}
              >
                <span>{tChat("tabFriends")}</span>
                {Boolean(requestsQuery.data?.incoming?.length) && (
                  <span className="flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-black">
                    {requestsQuery.data?.incoming.length}
                  </span>
                )}
              </button>
            </div>

            {sidebarTab === "chats" ? (
              <>
                {/* Filter Search Input */}
                <div className="p-3 pb-2 shrink-0">
                  <div className="relative">
                    <input
                      type="text"
                      value={filterQuery}
                      onChange={(e) => setFilterQuery(e.target.value)}
                      placeholder="Search chats..."
                      className="h-8 w-full rounded-xl border border-border bg-surface-container px-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                    />
                    {filterQuery && (
                      <button
                        onClick={() => setFilterQuery("")}
                        className="absolute right-2.5 top-2 text-xs text-muted-foreground hover:text-foreground"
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
                      <p className="text-xs text-muted-foreground">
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
                        className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-left transition-all duration-200 ${
                          isSelected
                            ? "bg-primary/10 text-primary dark:bg-white/[0.08] dark:text-white border-primary/40 shadow-md shadow-primary/5 pl-3"
                            : "border-transparent hover:bg-surface-container hover:pl-3 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/20 text-primary font-semibold text-xs border border-primary/30">
                            {other?.isAi ? "🤖" : title.charAt(0).toUpperCase()}
                            <span className="absolute bottom-0 right-0 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-[#0c0808]" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate flex items-center gap-1.5 text-foreground">
                              <span>{title}</span>
                              {other?.isAi && (
                                <span className="rounded bg-primary/20 text-[9px] text-primary px-1 font-mono">
                                  AI
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-muted-foreground truncate mt-0.5">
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
              </>
            ) : (
              /* Friends & Requests Tab */
              <div className="flex-1 overflow-y-auto px-2 space-y-4 py-2 min-h-0">
                {/* Incoming Requests */}
                {Boolean(requestsQuery.data?.incoming && requestsQuery.data.incoming.length > 0) && (
                  <div className="space-y-1.5">
                    <div className="px-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                        {tChat("incomingRequests")} ({requestsQuery.data!.incoming.length})
                      </span>
                    </div>
                    {requestsQuery.data!.incoming.map((req) => (
                      <div
                        key={req.id}
                        className="flex flex-col gap-2 p-2.5 rounded-xl border border-border bg-surface-container"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/20 text-primary font-semibold text-xs border border-primary/30">
                            {req.user.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-foreground truncate">{req.user.name}</p>
                            <p className="text-[10px] text-muted-foreground truncate">{req.user.email}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => acceptRequestMutation.mutate(req.id)}
                            disabled={acceptRequestMutation.isPending}
                            className="flex-1 py-1 px-2 rounded-lg bg-primary text-white font-semibold text-xs hover:bg-primary/90 transition-colors"
                          >
                            {tChat("accept")}
                          </button>
                          <button
                            onClick={() => rejectRequestMutation.mutate(req.id)}
                            disabled={rejectRequestMutation.isPending}
                            className="py-1 px-2.5 rounded-lg bg-surface-container-high text-muted-foreground hover:text-foreground font-medium text-xs hover:bg-surface-container transition-colors border border-border"
                          >
                            {tChat("decline")}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Sent / Outgoing Requests */}
                {Boolean(requestsQuery.data?.outgoing && requestsQuery.data.outgoing.length > 0) && (
                  <div className="space-y-1.5">
                    <div className="px-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        {tChat("outgoingRequests")} ({requestsQuery.data!.outgoing.length})
                      </span>
                    </div>
                    {requestsQuery.data!.outgoing.map((req) => (
                      <div
                        key={req.id}
                        className="flex items-center justify-between p-2 rounded-xl border border-border bg-surface-container-low"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-container text-foreground font-semibold text-xs">
                            {req.user.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-foreground truncate">{req.user.name}</p>
                            <span className="text-[10px] text-amber-500 font-medium">{tChat("requestSent")}</span>
                          </div>
                        </div>
                        <button
                          onClick={() => cancelRequestMutation.mutate(req.id)}
                          disabled={cancelRequestMutation.isPending}
                          className="text-[11px] text-muted-foreground hover:text-foreground px-2 py-0.5 rounded hover:bg-surface-container transition-colors"
                        >
                          {tChat("cancelRequest")}
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Connected Friends List */}
                <div className="space-y-1.5">
                  <div className="px-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      {tChat("friendsList")} ({friendsQuery.data?.length ?? 0})
                    </span>
                  </div>

                  {friendsQuery.isLoading && (
                    <div className="space-y-2 p-1">
                      <Skeleton className="h-12 w-full rounded-xl bg-white/[0.04]" />
                      <Skeleton className="h-12 w-full rounded-xl bg-white/[0.04]" />
                    </div>
                  )}

                  {!friendsQuery.isLoading && friendsQuery.data?.length === 0 && (
                    <div className="p-6 text-center space-y-3">
                      <p className="text-xs text-muted-foreground">{tChat("noFriends")}</p>
                      <Button
                        onClick={() => {
                          setIsModalOpen(true);
                          setConnectionFeedback(null);
                        }}
                        className="h-8 px-3 rounded-xl bg-primary/10 hover:bg-primary/20 text-xs font-semibold text-primary"
                      >
                        + Find Friends
                      </Button>
                    </div>
                  )}

                  {friendsQuery.data?.map((friend: FriendItem) => (
                    <div
                      key={friend.id}
                      className="group flex items-center justify-between p-2 rounded-xl border border-transparent hover:border-border hover:bg-surface-container transition-all"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/20 text-primary font-semibold text-xs border border-primary/30">
                          {friend.name.charAt(0).toUpperCase()}
                          <span className="absolute bottom-0 right-0 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-[#0c0808]" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-foreground truncate">{friend.name}</p>
                          <p className="text-[10px] text-muted-foreground truncate">{friend.email}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => {
                            if (friend.conversationId) {
                              handleSelectConversation(friend.conversationId);
                            } else {
                              createConversationMutation.mutate(friend.id);
                            }
                          }}
                          disabled={createConversationMutation.isPending}
                          className="px-2.5 py-1 rounded-lg bg-primary/20 text-primary hover:bg-primary/30 text-xs font-semibold transition-colors"
                        >
                          {tChat("startChat")}
                        </button>
                        <button
                          onClick={() => setUnfriendTarget(friend)}
                          className="opacity-0 group-hover:opacity-100 p-1 text-zinc-500 hover:text-red-400 transition-opacity"
                          title={tChat("removeFriend")}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>

          {/* Drag Resize Handle (Desktop Only) */}
          {!isMobile && sidebarOpen && (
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
          <div
            className={`flex-1 flex flex-col min-w-0 bg-transparent h-full ${
              isMobile && !activeConversationId ? "hidden" : "flex w-full"
            }`}
          >
            {activeConversation ? (
              <>
                {/* Active Chat Top Header */}
                <div className="flex h-12 shrink-0 items-center justify-between border-b border-white/[0.06] px-3 sm:px-4 bg-white/[0.02]">
                  <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                    {isMobile ? (
                      <button
                        onClick={handleBackToList}
                        className="rounded-xl p-1.5 text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors text-sm font-semibold flex items-center gap-1 shrink-0"
                        title="Back to chats"
                      >
                        <span className="text-base">←</span>
                      </button>
                    ) : (
                      !sidebarOpen && (
                        <button
                          onClick={() => setSidebarOpen(true)}
                          className="rounded-xl px-2.5 py-1.5 bg-white/[0.08] border border-white/[0.12] text-zinc-300 hover:text-white hover:bg-white/[0.16] hover:scale-105 active:scale-95 transition-all shadow-md flex items-center gap-1.5 shrink-0 text-xs font-semibold cursor-pointer"
                          title="Open sidebar"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 5l7 7-7 7M5 5l7 7-7 7" />
                          </svg>
                          <span className="hidden sm:inline">Chats</span>
                        </button>
                      )
                    )}

                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/20 text-primary font-semibold text-xs border border-primary/30 shrink-0">
                        {peer?.isAi ? "🤖" : (peer?.name?.charAt(0).toUpperCase() ?? "C")}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h2 className="text-xs sm:text-sm font-semibold text-foreground leading-tight truncate">
                            {activeConversation.title || peer?.name || "Conversation"}
                          </h2>
                          <button
                            onClick={() => {
                              setNewTitle(activeConversation.title || peer?.name || "");
                              setIsRenameOpen(true);
                            }}
                            className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-surface-container transition-colors text-xs"
                            title={tChat("renameChat")}
                          >
                            ✏️
                          </button>
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              otherUserTyping ? "bg-primary animate-pulse" : "bg-emerald-500"
                            }`}
                          />
                          <span>{otherUserTyping ? tChat("typing") : "Active"}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="hidden sm:inline-block text-[10px] font-mono text-muted-foreground bg-surface-container px-2 py-0.5 rounded-full border border-border">
                      Tip: @ai for assistant
                    </span>

                    {/* Audio Call */}
                    <Link href={`/chat/${activeConversationId}/call?type=audio`}>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 px-2.5 text-xs rounded-xl border-border hover:bg-surface-container text-foreground"
                        title={tChat("audioCall")}
                      >
                        📞 <span className="hidden sm:inline">{tChat("audioCall")}</span>
                      </Button>
                    </Link>

                    {/* Video Call */}
                    <Link href={`/chat/${activeConversationId}/call?type=video`}>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 px-2.5 text-xs rounded-xl border-border hover:bg-surface-container text-foreground"
                        title={tChat("videoCall")}
                      >
                        📹 <span className="hidden sm:inline">{tChat("videoCall")}</span>
                      </Button>
                    </Link>

                    {/* Delete Conversation */}
                    <button
                      onClick={() => {
                        if (activeConversationId) {
                          setDeleteConfirmConvId(activeConversationId);
                        }
                      }}
                      disabled={deleteConversationMutation.isPending}
                      className="h-7 w-7 flex items-center justify-center rounded-xl border border-border text-muted-foreground hover:text-rose-500 hover:border-rose-500/30 hover:bg-rose-500/10 transition-colors text-xs"
                      title={tChat("deleteChat")}
                    >
                      🗑️
                    </button>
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
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-container text-xl mb-3 border border-border">
                        💬
                      </div>
                      <p className="text-xs font-semibold text-foreground">No messages in this chat yet</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">Send a message below to start the conversation.</p>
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
                          <span className="text-[10px] text-muted-foreground mb-1 px-1 flex items-center gap-1">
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
                              : "border border-border bg-surface-container-low text-foreground rounded-bl-xs"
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
                              className={isMine ? "text-white" : "text-foreground"}
                            />
                          )}

                          <div
                            className={`mt-1 text-[9px] font-mono flex items-center justify-end gap-1 ${
                              isMine ? "text-white/70" : "text-muted-foreground"
                            }`}
                          >
                            <span>
                              {new Date(msg.createdAt).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                            {isMine && (
                              <span className="text-[10px] ml-0.5">
                                {msg.status === "read" ? "✓✓" : "✓"}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {/* Real-time Typing Bubble */}
                  {otherUserTyping && (
                    <div className="flex items-center gap-2 py-1">
                      <div className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-white font-semibold text-[10px]">
                        {peer?.name?.charAt(0).toUpperCase() ?? "•"}
                      </div>
                      <div className="flex items-center gap-1 bg-white/[0.06] border border-white/10 px-3 py-1.5 rounded-2xl rounded-bl-sm">
                        <span className="h-1.5 w-1.5 rounded-full bg-primary animate-bounce [animation-delay:-0.3s]" />
                        <span className="h-1.5 w-1.5 rounded-full bg-primary animate-bounce [animation-delay:-0.15s]" />
                        <span className="h-1.5 w-1.5 rounded-full bg-primary animate-bounce" />
                        <span className="text-[10px] text-zinc-400 ml-1.5">
                          {peer?.name ?? "User"} {tChat("typing")}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* AI Streaming Response */}
                  {streamingAiText && (
                    <div className="flex flex-col items-start">
                      <span className="text-[10px] text-primary mb-1 px-1 flex items-center gap-1 font-mono">
                        🤖 AI Assistant
                      </span>
                      <div className="max-w-[85%] rounded-2xl p-3 text-xs border border-primary/30 bg-primary/10 text-foreground rounded-bl-xs">
                        <FormattedText text={streamingAiText} className="text-foreground" />
                      </div>
                    </div>
                  )}

                  <div ref={messagesEndRef} />
                </div>

                {/* Bottom Input Composer */}
                <div className="border-t border-border p-3 bg-surface-container-low">
                  {sendError && (
                    <p className="text-xs text-rose-500 dark:text-rose-400 mb-2">{sendError}</p>
                  )}

                  {/* AI Draft Tools Bar */}
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!inputText.trim() || optimizeMutation.isPending}
                        onClick={() => optimizeMutation.mutate(inputText.trim())}
                        className="rounded-lg bg-surface-container px-2 py-0.5 text-[10px] font-medium text-muted-foreground hover:text-foreground hover:bg-surface-container-high transition-colors border border-border disabled:opacity-50"
                        title="AI Rewrite / Enhance"
                      >
                        {optimizeMutation.isPending ? "✨ Enhancing..." : "✨ Enhance"}
                      </button>
                      <button
                        type="button"
                        disabled={!inputText.trim() || translateMutation.isPending}
                        onClick={() => translateMutation.mutate(inputText.trim())}
                        className="rounded-lg bg-surface-container px-2 py-0.5 text-[10px] font-medium text-muted-foreground hover:text-foreground hover:bg-surface-container-high transition-colors border border-border disabled:opacity-50"
                        title="AI Translate to English"
                      >
                        {translateMutation.isPending ? "🌐 Translating..." : "🌐 Translate"}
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
                        className="h-10 w-10 shrink-0 flex items-center justify-center rounded-xl border border-white/10 bg-black/40 text-zinc-400 hover:text-white hover:bg-white/[0.08] hover:scale-105 active:scale-95 transition-all duration-200"
                        title="Record voice message"
                      >
                        🎙️
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={stopRecording}
                        className="h-10 px-3 shrink-0 flex items-center gap-2 rounded-xl bg-rose-600 text-white text-xs font-semibold shadow-lg shadow-rose-600/40 active:scale-95 transition-all"
                      >
                        <div className="flex items-center gap-0.5 h-3">
                          <span className="w-0.5 bg-white rounded-full sound-bar-1" />
                          <span className="w-0.5 bg-white rounded-full sound-bar-2" />
                          <span className="w-0.5 bg-white rounded-full sound-bar-3" />
                        </div>
                        <span>{recordingSeconds}s Stop</span>
                      </button>
                    )}

                    {/* Textarea Input */}
                    <textarea
                      ref={textareaRef}
                      value={inputText}
                      onChange={handleInputChange}
                      onKeyDown={handleKeyDown}
                      placeholder={
                        isRecording ? "Recording voice message..." : "Type a message... (@ai for AI help)"
                      }
                      disabled={isRecording}
                      rows={1}
                      className="flex-1 max-h-28 min-h-[40px] resize-none rounded-xl border border-border bg-surface-container px-3 py-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:shadow-lg focus:shadow-primary/20 focus:outline-none transition-all duration-200"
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
              <div className="relative flex flex-1 flex-col items-center justify-center py-20 text-center">
                {!sidebarOpen && !isMobile && (
                  <button
                    onClick={() => setSidebarOpen(true)}
                    className="absolute top-4 left-4 z-20 flex items-center gap-1.5 rounded-xl px-3 py-2 bg-surface-container border border-border text-xs font-semibold text-foreground hover:bg-surface-container-high transition-all shadow-xl backdrop-blur-md cursor-pointer hover:scale-105 active:scale-95"
                    title="Open sidebar"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 5l7 7-7 7M5 5l7 7-7 7" />
                    </svg>
                    <span>Show Chats</span>
                  </button>
                )}
                <div className="flex h-14 w-14 items-center justify-center rounded-3xl bg-surface-container text-2xl mb-3 border border-border animate-float">
                  💬
                </div>
                <h3 className="text-sm font-semibold text-foreground">Select a conversation</h3>
                <p className="text-xs text-muted-foreground mt-1 mb-4 max-w-xs">
                  Choose a chat from the sidebar or start a new direct message.
                </p>
                <div className="flex items-center gap-2">
                  {!sidebarOpen && !isMobile && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setSidebarOpen(true)}
                      className="rounded-xl text-xs gap-1.5 border-white/10 hover:bg-white/[0.08]"
                    >
                      <span>📂</span>
                      <span>Show Sidebar</span>
                    </Button>
                  )}
                  <Button size="sm" onClick={() => setIsModalOpen(true)} className="rounded-xl text-xs">
                    + Start New Chat
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* New Chat & Search Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-sm font-semibold text-foreground">Find People & Connect</h3>
              <button
                onClick={() => {
                  setIsModalOpen(false);
                  setSearchQuery("");
                  setConnectionFeedback(null);
                }}
                className="rounded-lg p-1 text-xs text-muted-foreground hover:text-foreground"
              >
                ✕
              </button>
            </div>

            {connectionFeedback && (
              <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/20 text-xs text-primary font-medium flex items-center gap-2">
                <span>✓</span>
                <span>{connectionFeedback}</span>
              </div>
            )}

            <div className="space-y-3">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search user by name, email, or phone..."
                autoFocus
                className="h-10 w-full rounded-xl border border-border bg-surface-container px-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
              />

              <div className="max-h-64 overflow-y-auto space-y-1">
                {searchUsersQuery.isLoading && (
                  <div className="space-y-2 py-2">
                    <Skeleton className="h-12 w-full rounded-xl bg-surface-container" />
                    <Skeleton className="h-12 w-full rounded-xl bg-surface-container" />
                  </div>
                )}

                {searchQuery.trim() && searchUsersQuery.data?.length === 0 && !searchUsersQuery.isLoading && (
                  <p className="text-xs text-muted-foreground text-center py-4">No users found</p>
                )}

                {searchUsersQuery.data?.map((targetUser: UserSearchResult) => {
                  const isConnected = targetUser.connectionStatus === "connected" || targetUser.isAi;
                  const isPendingSent = targetUser.connectionStatus === "pending_sent";
                  const isPendingReceived = targetUser.connectionStatus === "pending_received";

                  return (
                    <div
                      key={targetUser.id}
                      className="w-full flex items-center justify-between p-2.5 rounded-xl border border-border bg-surface-container hover:bg-surface-container-high transition-all text-left"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/20 text-primary font-semibold text-xs border border-primary/30">
                          {targetUser.isAi ? "🤖" : targetUser.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-foreground truncate flex items-center gap-1.5">
                            <span>{targetUser.name}</span>
                            {targetUser.connectionStatus === "connected" && !targetUser.isAi && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-medium">
                                {tChat("connected")}
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-muted-foreground truncate">{targetUser.email}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isConnected ? (
                          <button
                            onClick={() => createConversationMutation.mutate(targetUser.id)}
                            disabled={createConversationMutation.isPending}
                            className="px-2.5 py-1 rounded-lg bg-primary text-white font-semibold text-xs hover:bg-primary/90 transition-colors"
                          >
                            Chat →
                          </button>
                        ) : isPendingSent ? (
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] text-amber-500 font-medium">
                              {tChat("requestSent")}
                            </span>
                            {targetUser.connectionRequestId && (
                              <button
                                onClick={() => cancelRequestMutation.mutate(targetUser.connectionRequestId!)}
                                disabled={cancelRequestMutation.isPending}
                                className="text-[10px] text-muted-foreground hover:text-foreground px-1.5 py-0.5 rounded hover:bg-surface-container-high"
                              >
                                {tChat("cancelRequest")}
                              </button>
                            )}
                          </div>
                        ) : isPendingReceived ? (
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => {
                                if (targetUser.connectionRequestId) {
                                  acceptRequestMutation.mutate(targetUser.connectionRequestId);
                                }
                              }}
                              disabled={acceptRequestMutation.isPending}
                              className="px-2 py-0.5 rounded-lg bg-primary text-white font-semibold text-xs hover:bg-primary/90"
                            >
                              {tChat("accept")}
                            </button>
                            <button
                              onClick={() => {
                                if (targetUser.connectionRequestId) {
                                  rejectRequestMutation.mutate(targetUser.connectionRequestId);
                                }
                              }}
                              disabled={rejectRequestMutation.isPending}
                              className="px-2 py-0.5 rounded-lg bg-surface-container text-muted-foreground font-medium text-xs hover:bg-surface-container-high"
                            >
                              {tChat("decline")}
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => sendConnectionMutation.mutate(targetUser.id)}
                            disabled={sendConnectionMutation.isPending}
                            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container text-foreground font-medium text-xs hover:bg-primary hover:text-white transition-colors"
                          >
                            <span>+</span>
                            <span>{tChat("connect")}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Rename Conversation Modal */}
      {isRenameOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-sm font-semibold text-foreground">{tChat("renameChat")}</h3>
              <button
                onClick={() => setIsRenameOpen(false)}
                className="rounded-lg p-1 text-xs text-muted-foreground hover:text-foreground"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder={tChat("nicknamePlaceholder")}
                autoFocus
                className="h-10 w-full rounded-xl border border-border bg-surface-container px-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
              />

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (activeConversationId) {
                      suggestTitleMutation.mutate(activeConversationId);
                    }
                  }}
                  disabled={suggestTitleMutation.isPending}
                  className="text-xs text-primary font-medium hover:underline flex items-center gap-1"
                >
                  <span>✨</span>
                  <span>{suggestTitleMutation.isPending ? "..." : tChat("aiSuggest")}</span>
                </button>

                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setIsRenameOpen(false)}
                    className="h-8 text-xs text-muted-foreground hover:text-foreground"
                  >
                    {tChat("cancel")}
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      if (activeConversationId && newTitle.trim()) {
                        renameConversationMutation.mutate({
                          convId: activeConversationId,
                          title: newTitle.trim(),
                        });
                      }
                    }}
                    disabled={!newTitle.trim() || renameConversationMutation.isPending}
                    className="h-8 text-xs font-semibold"
                  >
                    {renameConversationMutation.isPending ? "..." : tChat("save")}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Conversation Confirmation Modal */}
      <ConfirmModal
        isOpen={Boolean(deleteConfirmConvId)}
        onClose={() => setDeleteConfirmConvId(null)}
        onConfirm={() => {
          if (deleteConfirmConvId) {
            deleteConversationMutation.mutate(deleteConfirmConvId);
            setDeleteConfirmConvId(null);
          }
        }}
        title={tChat("deleteChat")}
        description={tChat("deleteConfirm")}
        confirmText={t("delete")}
        cancelText={t("cancel")}
        variant="danger"
        isLoading={deleteConversationMutation.isPending}
      />

      {/* Unfriend Confirmation Modal */}
      <ConfirmModal
        isOpen={Boolean(unfriendTarget)}
        onClose={() => setUnfriendTarget(null)}
        onConfirm={() => {
          if (unfriendTarget) {
            removeFriendMutation.mutate(unfriendTarget.id);
            setUnfriendTarget(null);
          }
        }}
        title={tChat("removeFriend")}
        description={
          unfriendTarget
            ? `Are you sure you want to remove ${unfriendTarget.name} from your friends? You will no longer be able to message each other until reconnected.`
            : ""
        }
        confirmText="Remove"
        cancelText={t("cancel")}
        variant="danger"
        isLoading={removeFriendMutation.isPending}
      />

      {/* General Notice / Alert Modal */}
      <ConfirmModal
        isOpen={Boolean(alertInfo)}
        onClose={() => setAlertInfo(null)}
        title={alertInfo?.title ?? "Notice"}
        description={alertInfo?.description}
        variant={alertInfo?.variant ?? "warning"}
        showCancel={false}
        confirmText="OK"
      />
    </div>
  );
}
