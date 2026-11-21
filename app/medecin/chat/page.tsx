"use client";

import { useUser } from "@/lib/session";
import { ChatApp } from "@/components/chat/ChatApp";

export default function DoctorChatPage() {
  const user = useUser();

  return (
    <div className="h-screen">
      <ChatApp />
    </div>
  );
}