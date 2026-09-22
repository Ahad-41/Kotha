"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { AppHeader } from "@/components/app-header";
import { FormattedText } from "@/components/formatted-text";
import { Button } from "@/components/ui/button";
import { TerminalPanel } from "@/components/ui/terminal-panel";
import { useAuthBootstrap } from "@/hooks/use-auth-bootstrap";
import { api, AudioItem } from "@/lib/api";

interface ChatMessageView {
  role: "user" | "assistant";
  content: string;
}

const QUICK_PROMPTS = [
  "How does DPDFNet remove background noise?",
  "What is the difference between baseline and dpdfnet2?",
  "How do I improve speech clarity in a noisy environment?",
  "কীভাবে আমার রেকর্ডিংয়ের ব্যাকগ্রাউন্ড নয়েজ দূর করব?",
];

export default function AssistantPage() {
  const t = useTranslations("common");
  const router = useRouter();
  const { accessToken, user, isLoading } = useAuthBootstrap();

  const [messages, setMessages] = useState<ChatMessageView[]>([
    {
      role: "assistant",
      content:
        "Hello! I am **Kotha AI Assistant** 🎙️\n\nI can answer questions about noise reduction, analyze your audio transcripts, and help improve speech clarity. How can I help you today?",
    },
  ]);
  const [inputText, setInputText] = useState("");
  const [selectedAudioId, setSelectedAudioId] = useState<string>("");
  const [isStreaming, setIsStreaming] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isLoading && !accessToken) {
      router.replace("/login");
    }
  }, [isLoading, accessToken, router]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isStreaming]);

  const audioListQuery = useQuery({
    queryKey: ["audio-list-assistant", accessToken],
    queryFn: () => api.listAudio(accessToken as string, { limit: 20 }),
    enabled: Boolean(accessToken),
  });

  async function handleSend(textToSend?: string) {
    const text = (textToSend ?? inputText).trim();
    if (!text || isStreaming || !accessToken) return;

    setInputText("");
    const userMsg: ChatMessageView = { role: "user", content: text };
    setMessages((prev) => [...prev, userMsg, { role: "assistant", content: "" }]);
    setIsStreaming(true);

    try {
      const audioIds = selectedAudioId ? [selectedAudioId] : undefined;
      let accumulated = "";

      for await (const chunk of api.assistantChatStream(accessToken, {
        message: text,
        audioIds,
      })) {
        if (chunk.error) {
          throw new Error(chunk.error);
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
    <div className="dark min-h-screen bg-[#050303] px-4 py-6 text-on-surface selection:bg-primary-container selection:text-white md:px-8">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-8">
        <AppHeader user={user} />

        <main className="mx-auto flex h-[calc(100vh-140px)] w-full max-w-5xl flex-col gap-6">

      <TerminalPanel
        path="assistant/session"
        statusLabel={isStreaming ? "STREAMING" : "READY"}
        statusTone={isStreaming ? "active" : "idle"}
        className="flex flex-1 flex-col overflow-hidden"
      >
      <div className="flex flex-1 flex-col overflow-hidden p-4 gap-4 min-h-0">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div>
            <h1 className="text-lg font-bold flex items-center gap-2">
              <span>🤖 Kotha AI Assistant</span>
              <span className="text-xs font-normal rounded-full bg-primary/10 text-primary px-2 py-0.5">
                DPDFNet & Speech Expert
              </span>
            </h1>
            <p className="text-xs text-muted-foreground">
              Ask questions or attach an audio recording to discuss its transcript.
            </p>
          </div>

          {/* Optional Audio Attachment */}
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground hidden sm:inline">Attach Recording:</span>
            {audioListQuery.isError ? (
              <Button variant="outline" size="sm" onClick={() => audioListQuery.refetch()}>
                {t("retry")}
              </Button>
            ) : (
              <select
                aria-label="Attach audio recording"
                value={selectedAudioId}
                onChange={(e) => setSelectedAudioId(e.target.value)}
                disabled={audioListQuery.isLoading}
                className="h-8 max-w-[180px] truncate rounded-md border bg-background px-2 text-xs disabled:opacity-50"
              >
                <option value="">
                  {audioListQuery.isLoading ? t("loading") : "None (General Q&A)"}
                </option>
                {audioListQuery.data?.items.map((item: AudioItem) => (
                  <option key={item.id} value={item.id}>
                    {item.title || "Untitled Recording"}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Message Thread */}
        <div className="flex-1 overflow-y-auto space-y-3 pr-2">
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs sm:text-sm leading-relaxed ${
                  msg.role === "user"
                    ? "bg-primary text-primary-foreground font-medium whitespace-pre-wrap break-words"
                    : "bg-[#141113]/90 text-neutral-200 border border-[#262626] shadow-md"
                }`}
              >
                {msg.content ? (
                  <FormattedText text={msg.content} />
                ) : (
                  <div className="flex items-center gap-1.5 py-1 text-xs text-muted-foreground">
                    <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-primary" />
                    <span>Thinking...</span>
                  </div>
                )}
                {isStreaming && idx === messages.length - 1 && msg.role === "assistant" && msg.content && (
                  <span className="inline-block h-3.5 w-1.5 ml-1 animate-pulse bg-primary align-middle" />
                )}
              </div>
            </div>
          ))}

          {isStreaming && (
            <div className="flex justify-start">
              <div className="flex items-center gap-1.5 rounded-2xl bg-muted/80 border px-4 py-2 text-xs text-muted-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-primary animate-ping" />
                <span>Thinking...</span>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Quick Prompts (if only greeting exists) */}
        {messages.length <= 1 && (
          <div className="flex flex-wrap gap-2 pt-2">
            {QUICK_PROMPTS.map((prompt, i) => (
              <button
                key={i}
                onClick={() => handleSend(prompt)}
                className="text-[11px] rounded-full border bg-muted/30 px-3 py-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors text-left"
              >
                💡 {prompt}
              </button>
            ))}
          </div>
        )}

        {/* Input bar */}
        <div className="border-t pt-3 flex gap-2">
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleSend();
            }}
            placeholder={
              selectedAudioId
                ? "Ask a question about the attached recording..."
                : "Ask anything about noise enhancement or speech..."
            }
            className="flex-1 rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
            disabled={isStreaming}
          />
          <Button onClick={() => handleSend()} disabled={!inputText.trim() || isStreaming}>
            Send
          </Button>
        </div>
      </div>
      </TerminalPanel>
        </main>
      </div>
    </div>
  );
}
