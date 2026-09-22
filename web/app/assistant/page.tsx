"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { AppHeader } from "@/components/app-header";
import { FormattedText } from "@/components/formatted-text";
import { Button } from "@/components/ui/button";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { useAuthBootstrap } from "@/hooks/use-auth-bootstrap";
import { api, ConversationItem, MessageItem } from "@/lib/api";

interface ChatMessageView {
  role: "user" | "assistant";
  content: string;
}

export default function AssistantPage() {
  const t = useTranslations("common");
  const router = useRouter();
  const queryClient = useQueryClient();
  const { accessToken, user, isLoading } = useAuthBootstrap();

  const [currentConversationId, setCurrentConversationId] = useState<string | null>(null);
  const [deleteConfirmSessionId, setDeleteConfirmSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageView[]>([]);
  const [inputText, setInputText] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState<number>(260);
  const [isDraggingSidebar, setIsDraggingSidebar] = useState<boolean>(false);
  const isResizingRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  // Rename conversation state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const userScrolledUpRef = useRef<boolean>(false);
  const [showScrollBottom, setShowScrollBottom] = useState<boolean>(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Restore sidebar width from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem("kotha_assistant_sidebar_width");
      if (saved) {
        const parsed = parseInt(saved, 10);
        if (!isNaN(parsed) && parsed >= 200 && parsed <= 500) {
          setSidebarWidth(parsed);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  // Handle smooth drag resizing for sidebar
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizingRef.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const newWidth = Math.min(Math.max(e.clientX - rect.left, 200), 500);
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
            localStorage.setItem("kotha_assistant_sidebar_width", current.toString());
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

  function handleScroll() {
    if (!scrollContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current;
    const isNearBottom = scrollHeight - scrollTop - clientHeight < 80;
    userScrolledUpRef.current = !isNearBottom;
    setShowScrollBottom(!isNearBottom);
  }

  function scrollToBottom(behavior: ScrollBehavior = "smooth") {
    userScrolledUpRef.current = false;
    setShowScrollBottom(false);
    messagesEndRef.current?.scrollIntoView({ behavior });
  }

  useEffect(() => {
    // Only auto-scroll if user has NOT scrolled up
    if (!userScrolledUpRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: isStreaming ? "auto" : "smooth" });
    }
  }, [messages, isStreaming]);

  // Load Assistant chat sessions
  const sessionsQuery = useQuery({
    queryKey: ["assistant-conversations", accessToken],
    queryFn: () => api.getConversations(accessToken as string, "assistant"),
    enabled: Boolean(accessToken),
  });

  // Load messages when selecting a session
  async function selectConversation(convId: string) {
    if (!accessToken || convId === currentConversationId) return;
    setCurrentConversationId(convId);
    setEditingId(null);
    userScrolledUpRef.current = false;
    setShowScrollBottom(false);
    try {
      const history = await api.getMessages(accessToken, convId, undefined, 50);
      if (history && history.length > 0) {
        const mapped: ChatMessageView[] = history.map((m: MessageItem) => ({
          role: m.sender.isAi ? "assistant" : "user",
          content: m.body || "",
        }));
        setMessages(mapped);
      } else {
        setMessages([]);
      }
    } catch {
      setMessages([]);
    }
  }

  // Delete an AI chat session
  const deleteSessionMutation = useMutation({
    mutationFn: (convId: string) => api.deleteConversation(accessToken as string, convId),
    onSuccess: (_, deletedId) => {
      queryClient.invalidateQueries({ queryKey: ["assistant-conversations"] });
      if (currentConversationId === deletedId) {
        startNewChat();
      }
    },
  });

  // Rename conversation
  const renameMutation = useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) =>
      api.renameConversation(accessToken as string, id, title),
    onSuccess: () => {
      setEditingId(null);
      queryClient.invalidateQueries({ queryKey: ["assistant-conversations"] });
    },
  });

  // AI suggest title for conversation
  const suggestTitleMutation = useMutation({
    mutationFn: (id: string) => api.suggestTitle(accessToken as string, id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["assistant-conversations"] });
    },
  });

  function startNewChat() {
    setCurrentConversationId(null);
    setMessages([]);
    setInputText("");
    setEditingId(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  }

  async function handleSend(textToSend?: string) {
    const text = (textToSend ?? inputText).trim();
    if (!text || isStreaming || !accessToken) return;

    userScrolledUpRef.current = false;
    setShowScrollBottom(false);
    setInputText("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }

    const userMsg: ChatMessageView = { role: "user", content: text };
    setMessages((prev) => [...prev, userMsg, { role: "assistant", content: "" }]);
    setIsStreaming(true);

    try {
      let accumulated = "";

      for await (const chunk of api.assistantChatStream(accessToken, {
        conversationId: currentConversationId || undefined,
        message: text,
      })) {
        if (chunk.error) {
          throw new Error(chunk.error);
        }

        if (chunk.conversationId && !currentConversationId) {
          setCurrentConversationId(chunk.conversationId);
          queryClient.invalidateQueries({ queryKey: ["assistant-conversations"] });
        }

        if (chunk.token) {
          accumulated += chunk.token;
          setMessages((prev) => {
            const copy = [...prev];
            const lastIdx = copy.length - 1;
            if (lastIdx >= 0 && copy[lastIdx].role === "assistant") {
              copy[lastIdx] = { ...copy[lastIdx], content: accumulated };
            }
            return copy;
          });
        }

        if (chunk.done && chunk.reply && !accumulated) {
          accumulated = chunk.reply;
          setMessages((prev) => {
            const copy = [...prev];
            const lastIdx = copy.length - 1;
            if (lastIdx >= 0 && copy[lastIdx].role === "assistant") {
              copy[lastIdx] = { ...copy[lastIdx], content: accumulated };
            }
            return copy;
          });
        }
      }
    } catch (err) {
      setMessages((prev) => {
        const copy = [...prev];
        const lastIdx = copy.length - 1;
        const errText = `⚠️ Failed to get response: ${(err as Error).message}`;
        if (lastIdx >= 0 && copy[lastIdx].role === "assistant" && !copy[lastIdx].content) {
          copy[lastIdx] = { ...copy[lastIdx], content: errText };
          return copy;
        }
        return [...prev, { role: "assistant", content: errText }];
      });
    } finally {
      setIsStreaming(false);
      queryClient.invalidateQueries({ queryKey: ["assistant-conversations"] });
    }
  }

  function handleCopy(content: string, index: number) {
    navigator.clipboard.writeText(content);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  }

  const sessions = sessionsQuery.data || [];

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

      {/* Main Assistant Split Canvas */}
      <div className="flex-1 flex min-h-0 px-3 py-3 md:px-6">
        <div
          ref={containerRef}
          className="flex flex-1 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0c0808]/90 backdrop-blur-xl shadow-2xl relative"
        >
          {/* Left Sidebar: Minimalist Chat History */}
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
            {/* Sidebar Top: New Chat + Minimize Button */}
            <div className="p-3 border-b border-white/[0.06] flex items-center justify-between gap-2 shrink-0">
              <Button
                onClick={startNewChat}
                className="flex-1 justify-start gap-2 rounded-xl bg-white/[0.08] text-white hover:bg-white/[0.14] text-xs font-semibold h-9 shadow-sm"
              >
                <span className="text-base leading-none font-light">+</span>
                <span>New Chat</span>
              </Button>

              {/* Sidebar Minimize Button (inside sidebar) */}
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

            <div className="px-3 py-1.5 shrink-0">
              <span className="text-xs font-medium text-zinc-400">
                Recent chats
              </span>
            </div>

            <div className="flex-1 overflow-y-auto px-2 space-y-1 min-h-0">
              {sessionsQuery.isLoading && (
                <div className="space-y-2 p-2">
                  <div className="h-8 rounded-lg bg-white/[0.04] animate-pulse" />
                  <div className="h-8 rounded-lg bg-white/[0.04] animate-pulse" />
                </div>
              )}

              {sessions.length === 0 && !sessionsQuery.isLoading && (
                <div className="p-4 text-center">
                  <p className="text-xs text-zinc-500">No chat history yet</p>
                </div>
              )}

              {sessions.map((session: ConversationItem) => {
                const isActive = session.id === currentConversationId;
                const title = session.title || session.lastMessage?.body || "AI Conversation";
                const isEditing = editingId === session.id;

                if (isEditing) {
                  return (
                    <div
                      key={session.id}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/[0.08] border border-primary/40"
                    >
                      <input
                        type="text"
                        value={editingTitle}
                        onChange={(e) => setEditingTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            renameMutation.mutate({ id: session.id, title: editingTitle });
                          } else if (e.key === "Escape") {
                            setEditingId(null);
                          }
                        }}
                        onBlur={() => {
                          if (editingTitle.trim() && editingTitle !== session.title) {
                            renameMutation.mutate({ id: session.id, title: editingTitle });
                          } else {
                            setEditingId(null);
                          }
                        }}
                        autoFocus
                        className="flex-1 bg-transparent text-xs text-white focus:outline-none"
                      />
                      <button
                        onClick={() => renameMutation.mutate({ id: session.id, title: editingTitle })}
                        className="text-[10px] text-primary hover:text-white"
                        title="Save"
                      >
                        ✓
                      </button>
                      <button
                        onClick={() => setEditingId(null)}
                        className="text-[10px] text-zinc-400 hover:text-white"
                        title="Cancel"
                      >
                        ✕
                      </button>
                    </div>
                  );
                }

                const isFixed = Boolean(
                  session.title &&
                  session.title !== "New Chat" &&
                  session.title !== "Untitled"
                );

                return (
                  <div
                    key={session.id}
                    onClick={() => selectConversation(session.id)}
                    className={`group relative flex items-center justify-between rounded-xl px-3 py-2 text-xs transition-all cursor-pointer ${
                      isActive
                        ? "bg-white/[0.1] text-white font-medium"
                        : "text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-200"
                    }`}
                  >
                    <span className="truncate pr-2 flex-1">{title}</span>

                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      {/* AI Suggest Title Button - only if title is not yet fixed */}
                      {!isFixed && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            suggestTitleMutation.mutate(session.id);
                          }}
                          className="rounded p-1 text-zinc-400 hover:text-primary hover:bg-primary/10 transition-colors"
                          title="AI Suggest Title"
                        >
                          <span className="text-[11px]">✨</span>
                        </button>
                      )}

                      {/* Rename Button - manual rename is always available */}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingId(session.id);
                          setEditingTitle(session.title || "");
                        }}
                        className="rounded p-1 text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors"
                        title="Rename chat"
                      >
                        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                        </svg>
                      </button>

                      {/* Delete Button */}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteConfirmSessionId(session.id);
                        }}
                        className="rounded p-1 text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                        title="Delete chat"
                      >
                        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Draggable Resize Handle on the right border of sidebar */}
            {sidebarOpen && (
              <div
                onMouseDown={(e) => {
                  e.preventDefault();
                  isResizingRef.current = true;
                  setIsDraggingSidebar(true);
                  document.body.style.cursor = "col-resize";
                  document.body.style.userSelect = "none";
                }}
                className="absolute top-0 right-0 w-1.5 h-full cursor-col-resize hover:bg-white/20 active:bg-primary transition-colors z-30 group/resizer flex items-center justify-center"
                title="Drag to resize sidebar"
              >
                <div className="w-0.5 h-6 bg-white/20 group-hover/resizer:bg-white/60 rounded-full transition-colors" />
              </div>
            )}
          </aside>

          {/* Right Main Conversation Area (No top header, fully minimal) */}
          <main className="flex-1 flex flex-col h-full min-w-0 overflow-hidden bg-[#070505]/70 relative">
            {/* Subtle Expand Sidebar Button when sidebar is collapsed */}
            {!sidebarOpen && (
              <button
                onClick={() => setSidebarOpen(true)}
                className="absolute top-4 left-4 z-20 rounded-xl p-2 bg-white/[0.06] border border-white/[0.1] text-zinc-400 hover:text-white hover:bg-white/[0.12] transition-all shadow-xl backdrop-blur-md"
                title="Open sidebar"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 5l7 7-7 7M5 5l7 7-7 7" />
                </svg>
              </button>
            )}

            {/* Scrollable Messages Canvas */}
            <div
              ref={scrollContainerRef}
              onScroll={handleScroll}
              className="flex-1 overflow-y-auto min-h-0 px-4 py-8 md:px-8"
            >
              <div className="max-w-3xl mx-auto h-full flex flex-col justify-between">
                {/* Ultra Minimal Welcome State */}
                {messages.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center min-h-[50vh] text-center px-4 select-none">
                    <h2 className="text-2xl sm:text-3xl font-medium tracking-tight text-white">
                      What can I help with today, {user?.name || "there"}?
                    </h2>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {messages.map((msg, idx) => {
                      const isUser = msg.role === "user";

                      return (
                        <div
                          key={idx}
                          className={`flex gap-3.5 ${isUser ? "justify-end" : "justify-start"}`}
                        >
                          {!isUser && (
                            <div className="flex h-7 w-7 shrink-0 select-none items-center justify-center rounded-lg bg-white/[0.08] text-white text-xs mt-0.5">
                              ✦
                            </div>
                          )}

                          <div
                            className={`group relative rounded-2xl px-4 py-3 leading-relaxed text-xs sm:text-sm transition-all ${
                              isUser
                                ? "max-w-[85%] bg-primary text-primary-foreground font-medium shadow-sm"
                                : "max-w-[92%] sm:max-w-[85%] bg-white/[0.03] border border-white/[0.06] text-zinc-200"
                            }`}
                          >
                            {msg.content ? (
                              <FormattedText text={msg.content} />
                            ) : (
                              <div className="flex items-center gap-2 py-1 text-xs text-zinc-400">
                                <span className="h-1.5 w-1.5 rounded-full bg-primary animate-ping" />
                                <span>Thinking...</span>
                              </div>
                            )}

                            {/* Blinking streaming cursor */}
                            {isStreaming && idx === messages.length - 1 && !isUser && msg.content && (
                              <span className="inline-block h-3.5 w-1.5 ml-1 animate-pulse bg-primary align-middle" />
                            )}

                            {/* Minimal Copy Action */}
                            {!isUser && msg.content && (
                              <div className="mt-2 pt-1.5 flex items-center justify-end text-[11px] text-zinc-500">
                                <button
                                  onClick={() => handleCopy(msg.content, idx)}
                                  className="hover:text-white transition-colors"
                                >
                                  {copiedIndex === idx ? "Copied" : "Copy"}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    <div ref={messagesEndRef} />
                  </div>
                )}
              </div>
            </div>

            {/* Floating Scroll to Bottom Button */}
            {showScrollBottom && (
              <button
                onClick={() => scrollToBottom("smooth")}
                className="absolute bottom-20 right-6 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-[#1e1919]/90 border border-white/[0.12] text-zinc-300 hover:text-white hover:bg-white/[0.1] shadow-2xl backdrop-blur-md transition-all"
                title="Scroll to bottom"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                </svg>
              </button>
            )}

            {/* Pinned Bottom Input Container (STAYS FIXED AT BOTTOM ALWAYS) */}
            <div className="shrink-0 p-3 md:p-4 bg-[#070505] border-t border-white/[0.04]">
              <div className="max-w-3xl mx-auto">
                <div className="relative flex items-end rounded-2xl border border-white/[0.12] bg-[#120e0e] shadow-xl p-2 focus-within:border-primary/60 focus-within:ring-1 focus-within:ring-primary/40 transition-all">
                  <textarea
                    ref={textareaRef}
                    value={inputText}
                    onChange={(e) => {
                      setInputText(e.target.value);
                      e.target.style.height = "auto";
                      e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleSend();
                      }
                    }}
                    rows={1}
                    placeholder="Message Kotha AI..."
                    className="flex-1 max-h-40 resize-none border-0 bg-transparent px-3 py-2 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none"
                    disabled={isStreaming}
                  />

                  <div className="flex items-center pb-1 pr-1 shrink-0">
                    <Button
                      size="sm"
                      onClick={() => handleSend()}
                      disabled={!inputText.trim() || isStreaming}
                      className="h-8 w-8 rounded-xl p-0 flex items-center justify-center bg-primary text-white hover:bg-primary/90 disabled:opacity-30"
                    >
                      {isStreaming ? (
                        <span className="h-3 w-3 rounded-full border-2 border-white border-t-transparent animate-spin" />
                      ) : (
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
                        </svg>
                      )}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </main>
        </div>
      </div>

      <ConfirmModal
        isOpen={Boolean(deleteConfirmSessionId)}
        onClose={() => setDeleteConfirmSessionId(null)}
        onConfirm={() => {
          if (deleteConfirmSessionId) {
            deleteSessionMutation.mutate(deleteConfirmSessionId);
            setDeleteConfirmSessionId(null);
          }
        }}
        title="Delete Conversation?"
        description="Are you sure you want to delete this AI assistant conversation? All messages in this session will be permanently deleted."
        confirmText="Delete"
        cancelText="Cancel"
        variant="danger"
        isLoading={deleteSessionMutation.isPending}
      />
    </div>
  );
}
