"use client";

import { useParams } from "next/navigation";
import { useUser } from "@/lib/session";
import { ChatApp } from "@/components/chat/ChatApp";

export default function PatientChatConversationPage() {
  const params = useParams<{ id: string }>();
  const conversationId = params.id;
  const user = useUser();

  if (typeof window !== "undefined") {
    sessionStorage.setItem("selectedConversationId", conversationId);
  }

  return (
    <div className="h-screen">
      <ChatApp />
    </div>
  );
}