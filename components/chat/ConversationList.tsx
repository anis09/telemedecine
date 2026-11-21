"use client";

import { useMemo } from "react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";

interface Conversation {
  id: string;
  participants: Array<{
    userId: string;
    role: string;
    unreadCount: number;
    lastReadAt: string | null;
    name?: string;
  }>;
  appointmentId?: string;
  subject?: string;
  lastMessageAt: string;
  lastMessagePreview: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface ConversationListProps {
  conversations: Conversation[];
  selectedId: string | null;
  currentUserId: string;
  onSelect: (id: string) => void;
  onlineUsers: Set<string>;
  loading?: boolean;
}

function getOtherParticipant(conversation: Conversation, currentUserId: string) {
  return conversation.participants.find((p) => p.userId !== currentUserId);
}

function formatTime(dateString: string): string {
  try {
    const date = new Date(dateString);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    
    if (diff < 60000) return "À l'instant";
    if (diff < 3600000) return `${Math.floor(diff / 60000)}min`;
    if (diff < 86400000) return format(date, "HH:mm", { locale: fr });
    if (diff < 604800000) return format(date, "EEE", { locale: fr });
    return format(date, "dd/MM/yyyy", { locale: fr });
  } catch {
    return "";
  }
}

function getRoleColor(role: string): string {
  switch (role) {
    case "DOCTOR": return "bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300";
    case "ADMIN": return "bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-300";
    default: return "bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300";
  }
}

function getRoleIcon(role: string): string {
  switch (role) {
    case "DOCTOR": return "🩺";
    case "ADMIN": return "🛡️";
    default: return "👤";
  }
}

export function ConversationList({
  conversations,
  selectedId,
  currentUserId,
  onSelect,
  onlineUsers,
  loading,
}: ConversationListProps) {
  const sortedConversations = useMemo(() => {
    return [...conversations].sort((a, b) => 
      new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
    );
  }, [conversations]);

  if (loading) {
    return (
      <div className="p-4 space-y-3">
        {[...Array(8)].map((_, i) => (
          <div key={i} className="h-16 animate-pulse bg-gray-200 dark:bg-gray-700 rounded-xl" />
        ))}
      </div>
    );
  }

  if (sortedConversations.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-8 text-center">
        <svg className="w-16 h-16 text-gray-300 dark:text-gray-600 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
        </svg>
        <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-1">Aucune conversation</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400">Commencez une nouvelle discussion</p>
      </div>
    );
  }

  return (
    <ul className="chat-conversation-rows" role="list">
      {sortedConversations.map((conversation) => {
        const other = getOtherParticipant(conversation, currentUserId);
        const isSelected = selectedId === conversation.id;
        const unreadCount = conversation.participants.find((p) => p.userId === currentUserId)?.unreadCount || 0;
        const isOnline = other ? onlineUsers.has(other.userId) : false;

        return (
          <li key={conversation.id}>
            <button
              onClick={() => onSelect(conversation.id)}
              className={`chat-conversation-row ${
                isSelected
                  ? "bg-blue-50 dark:bg-blue-900/20 border-r-2 border-blue-500"
                  : "hover:bg-gray-50 dark:hover:bg-gray-800"
              }`}
            >
              {/* Avatar */}
              <div className="relative flex-shrink-0">
                <div className="chat-list-avatar">
                  {other?.name?.[0]?.toUpperCase() || getRoleIcon(other?.role || "PATIENT")}
                </div>
                {isOnline && (
                  <span className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-green-500 border-2 border-white dark:border-gray-800 rounded-full" title="En ligne" />
                )}
              </div>

              {/* Conversation Info */}
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <p className={`chat-list-name ${isSelected ? "is-selected" : ""}`}>
                      {other?.name || "Utilisateur"}
                    </p>
                    {other?.role && (
                      <span className={`chat-list-role ${getRoleColor(other.role)}`}>
                        {other.role === "DOCTOR" ? "Médecin" : other.role === "ADMIN" ? "Admin" : "Patient"}
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-gray-400 dark:text-gray-500 flex-shrink-0 whitespace-nowrap">
                    {formatTime(conversation.lastMessageAt)}
                  </span>
                </div>

                <div className="mt-1 flex items-center justify-between">
                  <p className={`text-sm truncate max-w-[200px] ${isSelected ? "text-gray-700 dark:text-gray-300" : "text-gray-500 dark:text-gray-400"}`}>
                    {conversation.lastMessagePreview || "Aucun message"}
                  </p>
                  {unreadCount > 0 && (
                    <span className="flex-shrink-0 ml-2 px-2 py-0.5 text-xs font-semibold text-white bg-blue-600 rounded-full">
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  )}
                </div>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}