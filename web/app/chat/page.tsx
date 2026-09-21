"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { AppHeader } from "@/components/app-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TerminalPanel } from "@/components/ui/terminal-panel";
import { useAuthBootstrap } from "@/hooks/use-auth-bootstrap";
import { api, ApiError, ConversationItem, UserSearchResult } from "@/lib/api";

export default function ChatInboxPage() {
  const t = useTranslations("common");
  const tChat = useTranslations("chat");
  const router = useRouter();
  const queryClient = useQueryClient();
  const { accessToken, user, isLoading } = useAuthBootstrap();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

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
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      router.push(`/chat/${newConv.id}`);
    },
    onError: (err) => {
      alert(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    },
  });

  if (isLoading || !accessToken) {
    return (
      <main className="flex flex-1 items-center justify-center p-4">
        <p className="text-muted-foreground">{t("loading")}</p>
      </main>
    );
  }

  const conversations = conversationsQuery.data || [];

  return (
    <div className="dark min-h-screen bg-[#050303] px-4 py-6 text-on-surface selection:bg-primary-container selection:text-white md:px-8">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-8">
        <AppHeader user={user} />

        <main className="mx-auto flex h-[calc(100vh-140px)] w-full max-w-5xl flex-col gap-6">

      <TerminalPanel
        path="chat/inbox"
        statusLabel={`${conversations.length} CONVERSATIONS`}
        statusTone="idle"
        className="flex flex-1 flex-col overflow-hidden"
      >
      <div className="flex flex-1 flex-col overflow-hidden p-4 gap-4 min-h-0">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div>
            <h1 className="text-lg font-bold">Conversations</h1>
            <p className="text-xs text-muted-foreground">
              Chat in real-time, send voice messages, or mention @ai for AI help.
            </p>
          </div>
          <Button size="sm" onClick={() => setIsModalOpen(true)}>
            + New Chat
          </Button>
        </div>

        {conversationsQuery.isLoading && (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-14 w-full rounded-xl" />
            ))}
          </div>
        )}

        {conversationsQuery.isError && (
          <Alert variant="destructive">
            <AlertDescription className="flex items-center justify-between gap-3">
              <span>{t("loadError")}</span>
              <Button variant="outline" size="sm" onClick={() => conversationsQuery.refetch()}>
                {t("retry")}
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {conversations.length === 0 && !conversationsQuery.isLoading && !conversationsQuery.isError && (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <p className="text-sm font-medium">No conversations yet</p>
              <p className="text-xs text-muted-foreground mt-1 mb-4">
                Start a direct conversation with someone or talk to Kotha AI.
              </p>
              <Button size="sm" onClick={() => setIsModalOpen(true)}>
                Start a Conversation
              </Button>
            </CardContent>
          </Card>
        )}

        <div className="flex-1 overflow-y-auto space-y-2 pr-1">
          {conversations.map((conv: ConversationItem) => {
            const otherMember =
              conv.members.find((m) => m.id !== user?.id) || conv.members[0];
            const title =
              conv.title || otherMember?.name || otherMember?.email || "Conversation";

            return (
              <Link
                key={conv.id}
                href={`/chat/${conv.id}`}
                className="flex items-center justify-between rounded-xl border p-3 bg-card hover:bg-muted/60 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary font-semibold text-sm">
                    {otherMember?.isAi ? "🤖" : title.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate flex items-center gap-1.5">
                      <span>{title}</span>
                      {otherMember?.isAi && (
                        <span className="rounded bg-primary/15 text-[10px] text-primary px-1 font-semibold">
                          AI
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      {conv.lastMessage
                        ? conv.lastMessage.type === "voice"
                          ? "🎙️ Voice message"
                          : conv.lastMessage.body
                        : "No messages yet"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {conv.unreadCount > 0 && (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                      {conv.unreadCount}
                    </span>
                  )}
                  <span className="text-[10px] text-muted-foreground">
                    {conv.lastMessage
                      ? new Date(conv.lastMessage.createdAt).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : ""}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
      </TerminalPanel>

      {/* New Conversation Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-md">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-base font-semibold">Start New Chat</CardTitle>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                ✕
              </button>
            </CardHeader>
            <CardContent className="space-y-4 pt-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search user by name or email..."
                className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
                autoFocus
              />

              <div className="max-h-60 overflow-y-auto space-y-1">
                {searchUsersQuery.isLoading && (
                  <p className="text-xs text-muted-foreground py-2">{t("loading")}</p>
                )}

                {searchUsersQuery.data?.map((u: UserSearchResult) => (
                  <div
                    key={u.id}
                    className={`flex items-center justify-between rounded-lg p-2 transition-colors ${
                      u.canMessage ? "hover:bg-muted cursor-pointer" : "opacity-60"
                    }`}
                    title={u.canMessage ? undefined : tChat("restrictedTooltip")}
                    onClick={() => u.canMessage && createConversationMutation.mutate(u.id)}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-semibold">
                        {u.isAi ? "🤖" : u.name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <p className="text-xs font-medium">{u.name}</p>
                        <p className="text-[11px] text-muted-foreground">{u.email}</p>
                      </div>
                    </div>
                    {u.canMessage ? (
                      <Button size="sm" variant="outline">
                        Chat
                      </Button>
                    ) : (
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                        {tChat("restricted")}
                      </span>
                    )}
                  </div>
                ))}

                {searchQuery && searchUsersQuery.data?.length === 0 && (
                  <p className="text-xs text-muted-foreground text-center py-4">
                    No users found matching &quot;{searchQuery}&quot;
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
        </main>
      </div>
    </div>
  );
}
