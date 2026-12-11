"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useUser } from "@/lib/session";
import { useSocket } from "./SocketProvider";
import { apiFetch } from "@/lib/api";

type NotificationItem = {
  id: string;
  type: string;
  title: string;
  message: string;
  data?: Record<string, unknown>;
  read: boolean;
  createdAt: string;
};

const icons: Record<string, string> = {
  CHAT_MESSAGE: "💬",
  CALL_INCOMING: "☎",
  APPOINTMENT_REQUEST: "📅",
  APPOINTMENT_ACCEPTED: "✅",
  APPOINTMENT_REFUSED: "❌",
  APPOINTMENT_CANCELLED: "🚫",
  APPOINTMENT_REMINDER: "⏰",
  VERIFICATION_UPDATE: "🔍",
  SYSTEM: "🔔",
};

export default function NotificationCenter() {
  const router = useRouter();
  const user = useUser();
  const { onNotification } = useSocket();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"ALL" | "UNREAD" | string>("ALL");

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/chat/notifications?limit=100")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Impossible de charger les notifications.");
        if (!Array.isArray(data.notifications)) return;
        if (cancelled) return;
        setNotifications((previous) => {
          const byId = new Map(previous.map((notification) => [notification.id, notification]));
          for (const notification of data.notifications as NotificationItem[]) {
            if (!byId.has(notification.id)) byId.set(notification.id, notification);
          }
          return Array.from(byId.values()).sort((first, second) =>
            new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime(),
          ).slice(0, 100);
        });
      })
      .catch((error: unknown) => {
        if (!cancelled) console.error("Failed to load notifications:", error);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => onNotification((notification) => {
    setNotifications((previous) => {
      if (previous.some((item) => item.id === notification.id)) return previous;
      return [notification, ...previous].slice(0, 100);
    });
  }), [onNotification]);

  const types = useMemo(
    () => Array.from(new Set(notifications.map((notification) => notification.type))),
    [notifications],
  );

  const filtered = notifications.filter((notification) => {
    if (filter === "UNREAD") return !notification.read;
    if (filter !== "ALL") return notification.type === filter;
    return true;
  });

  const markRead = async (notification: NotificationItem) => {
    if (!notification.read) {
      await apiFetch(`/api/chat/notifications/${notification.id}/read`, { method: "POST" });
      setNotifications((previous) =>
        previous.map((item) => item.id === notification.id ? { ...item, read: true } : item),
      );
    }

    if (
      (notification.type === "CHAT_MESSAGE" || notification.type === "CALL_INCOMING") &&
      notification.data?.conversationId
    ) {
      const segment = user.role === "ADMIN" ? "admin" : user.role === "DOCTOR" ? "medecin" : "patient";
      router.push(`/${segment}/chat/${String(notification.data.conversationId)}`);
    } else if (notification.data?.appointmentId) {
      const segment = user.role === "DOCTOR" ? "medecin" : "patient";
      router.push(`/${segment}/rendez-vous`);
    }
  };

  const markAll = async () => {
    await apiFetch("/api/chat/notifications/read-all", { method: "POST" });
    setNotifications((previous) => previous.map((item) => ({ ...item, read: true })));
  };

  const remove = async (notificationId: string) => {
    const response = await apiFetch(`/api/chat/notifications/${notificationId}`, { method: "DELETE" });
    if (response.ok) setNotifications((previous) => previous.filter((item) => item.id !== notificationId));
  };

  return (
    <main className="min-h-full bg-slate-50 p-4 md:p-8">
      <div className="mx-auto max-w-5xl">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-teal-700">Centre d&apos;activité</p>
            <h1 className="text-2xl font-bold text-slate-900">Notifications</h1>
          </div>
          <button type="button" onClick={markAll} className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Tout marquer comme lu
          </button>
        </header>

        <div className="mb-4 flex gap-2 overflow-x-auto pb-2">
          {["ALL", "UNREAD", ...types].map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold ${filter === value ? "bg-teal-700 text-white" : "border border-slate-200 bg-white text-slate-600"}`}
            >
              {value === "ALL" ? "Toutes" : value === "UNREAD" ? "Non lues" : value.replaceAll("_", " ")}
            </button>
          ))}
        </div>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {loading ? (
            <div className="p-10 text-center text-sm text-slate-500">Chargement des notifications…</div>
          ) : filtered.length === 0 ? (
            <div className="p-12 text-center">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-2xl">🔔</div>
              <h2 className="font-semibold text-slate-800">Aucune notification</h2>
              <p className="mt-1 text-sm text-slate-500">Vous êtes à jour.</p>
            </div>
          ) : (
            <ul>
              {filtered.map((notification) => (
                <li key={notification.id} className={`border-b border-slate-100 last:border-0 ${notification.read ? "" : "bg-teal-50/70"}`}>
                  <div className="flex gap-3 p-4">
                    <button type="button" onClick={() => void markRead(notification)} className="flex min-w-0 flex-1 gap-3 text-left">
                      <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-white text-xl shadow-sm">{icons[notification.type] || "🔔"}</span>
                      <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">{notification.title}</span>
                          {!notification.read && <span className="h-2 w-2 rounded-full bg-teal-600" aria-label="Non lue" />}
                        </span>
                        <span className="mt-1 block text-sm text-slate-600">{notification.message}</span>
                        <span className="mt-2 block text-xs text-slate-400">
                          {new Date(notification.createdAt).toLocaleString("fr-FR")}
                        </span>
                      </span>
                    </button>
                    <button type="button" onClick={() => void remove(notification.id)} className="self-start rounded-lg p-2 text-slate-400 hover:bg-white hover:text-red-600" aria-label="Supprimer la notification">
                      ✕
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
