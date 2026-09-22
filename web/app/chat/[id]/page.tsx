"use client";

import { useParams } from "next/navigation";
import { ChatInterface } from "@/components/chat-interface";

export default function ChatDetailPage() {
  const params = useParams<{ id: string }>();
  return <ChatInterface initialConversationId={params.id} />;
}
