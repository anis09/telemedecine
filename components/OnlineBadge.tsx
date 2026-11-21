"use client";

import { useEffect, useState } from "react";
import { syncPending } from "@/lib/feedbacks/service";
import { syncPendingForum } from "@/lib/forum/service";
import { useSocket } from "@/components/chat/SocketProvider";

export default function OnlineBadge() {
  const { isConnected } = useSocket();

  useEffect(() => {
    const update = () => {
      if (navigator.onLine) {
        syncPending().catch((e) => console.error("Synchronisation échouée :", e));
        syncPendingForum().catch((e) => console.error("Synchronisation du forum échouée :", e));
      }
    };

    if (navigator.onLine) update();
    window.addEventListener("online", update);
    return () => window.removeEventListener("online", update);
  }, []);

  return (
    <span
      className={`rounded-full px-3 py-1 text-xs ${
        isConnected ? "bg-green-100 text-green-700" : "bg-orange-100 text-orange-700"
      }`}
      aria-live="polite"
    >
      {isConnected ? "En ligne" : "Connexion indisponible"}
    </span>
  );
}
