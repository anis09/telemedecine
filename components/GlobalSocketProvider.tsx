"use client";

import { useAuth } from "@/lib/auth-client";
import { SocketProvider as ChatSocketProvider } from "@/components/chat/SocketProvider";
import { CallProvider } from "@/components/chat/CallProvider";
import { ReactNode, useEffect } from "react";

export function GlobalSocketProvider({ children }: { children: ReactNode }) {
  const { user, isAuthenticated } = useAuth();

  useEffect(() => {
    localStorage.removeItem("access_token");
  }, []);

  return (
    <ChatSocketProvider user={isAuthenticated && user
      ? { id: user.id, name: user.name, role: user.role }
      : { id: "", name: "", role: "PATIENT" }}>
      <CallProvider
        displayName={user?.name || "Utilisateur"}
        isAuthenticated={isAuthenticated}
      >
        {children}
      </CallProvider>
    </ChatSocketProvider>
  );
}