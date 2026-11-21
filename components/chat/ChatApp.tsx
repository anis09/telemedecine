"use client";

import { useState, useEffect } from "react";
import { useUser } from "@/lib/session";
import { useSocket } from "./SocketProvider";
import { ConversationList } from "./ConversationList";
import { ChatWindow } from "./ChatWindow";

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

export function ChatApp() {
  const user = useUser();
  const { isConnected, onConversationUpdate, onlineUsers } = useSocket();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [targets, setTargets] = useState<Array<{ id: string; name: string; role: string }>>([]);
  const [showNewConversation, setShowNewConversation] = useState(false);

  // Fetch initial conversations
  useEffect(() => {
    const fetchConversations = async () => {
      try {
        const res = await fetch("/api/chat/conversations");
        const data = await res.json();
        if (data.conversations) {
          setConversations(data.conversations);
          
          // Check for conversation ID from URL or sessionStorage
          let targetConversationId = selectedConversationId;
          if (!targetConversationId && typeof window !== "undefined") {
            targetConversationId = sessionStorage.getItem("selectedConversationId");
            sessionStorage.removeItem("selectedConversationId");
          }
          
          if (!targetConversationId && data.conversations.length > 0) {
            targetConversationId = data.conversations[0].id;
          }
          
          if (targetConversationId) {
            setSelectedConversationId(targetConversationId);
          }
        }
      } catch (error) {
        console.error("Failed to fetch conversations:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchConversations();
  }, [selectedConversationId]);

  useEffect(() => {
    if (user.role !== "ADMIN") return;
    fetch("/api/chat/admin/targets")
      .then((response) => response.json())
      .then((data) => {
        if (Array.isArray(data.targets)) setTargets(data.targets);
      })
      .catch(() => setTargets([]));
  }, [user.role]);

  // Listen for real-time conversation updates
  useEffect(() => {
    const unsubscribe = onConversationUpdate((data) => {
      setConversations((previous) => previous.map((conversation) => {
          if (conversation.id !== data.conversationId) return conversation;
          return {
            ...conversation,
            lastMessageAt: data.lastMessageAt || conversation.lastMessageAt,
            lastMessagePreview: data.lastMessagePreview ?? conversation.lastMessagePreview,
            participants: conversation.participants.map((participant) =>
              participant.userId === user.id && typeof data.unreadCount === "number"
                ? { ...participant, unreadCount: data.unreadCount }
                : participant,
            ),
          };
        }).sort((first, second) =>
          new Date(second.lastMessageAt).getTime() - new Date(first.lastMessageAt).getTime(),
        ));
    });
    return unsubscribe;
  }, [onConversationUpdate, user.id]);

  const handleSelectConversation = (conversationId: string) => {
    setSelectedConversationId(conversationId);
  };

  const handleCreateConversation = async (targetUserId: string, appointmentId?: string) => {
    try {
      const res = await fetch("/api/chat/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUserId, appointmentId }),
      });
      const data = await res.json();
      if (data.conversation) {
        setConversations((prev) => [data.conversation, ...prev]);
        setSelectedConversationId(data.conversation.id);
      }
    } catch (error) {
      console.error("Failed to create conversation:", error);
    }
  };

  const selectedConversation = conversations.find((c) => c.id === selectedConversationId);

  return (
    <div className="chat-app chat-shell">
      {/* Sidebar - Conversations */}
      <aside className={`chat-sidebar-panel ${selectedConversationId ? "chat-mobile-hidden" : ""}`}>
        {/* Header */}
        <div className="chat-side-header">
          <div className="flex items-center gap-3">
            <div className="chat-brand-icon">
              <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
            </div>
            <div>
              <p className="chat-eyebrow">RDV SANTÉ</p>
              <h1>Messages</h1>
              <p className="chat-conversation-count">{conversations.length} conversation{conversations.length !== 1 ? "s" : ""}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {/* Connection status */}
            <div className={`chat-connection ${isConnected ? "is-connected" : ""}`} title={isConnected ? "Connecté" : "Déconnecté"} />
          </div>
        </div>

        {showNewConversation && (
          <div className="chat-modal-backdrop" role="presentation" onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowNewConversation(false);
          }}>
            <div className="chat-new-modal" role="dialog" aria-modal="true" aria-labelledby="new-chat-title">
              <div className="chat-new-modal-header">
                <h2 id="new-chat-title">Nouvelle conversation</h2>
                <button type="button" onClick={() => setShowNewConversation(false)} aria-label="Fermer">×</button>
              </div>
              <div className="chat-new-modal-list">
                {targets.length === 0 ? (
                  <p>Aucun utilisateur disponible.</p>
                ) : targets.map((target) => (
                  <button
                    key={target.id}
                    type="button"
                    onClick={async () => {
                      await handleCreateConversation(target.id);
                      setShowNewConversation(false);
                    }}
                  >
                    <span className="chat-avatar">{target.name[0]?.toUpperCase() || "U"}</span>
                    <span>
                      <strong>{target.name}</strong>
                      <small>{target.role}</small>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Search */}
        <div className="chat-search-wrap">
          <div className="relative">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Rechercher..."
              className="chat-search-input"
            />
          </div>
        </div>

        {/* New conversation button (Admin only) */}
        {user.role === "ADMIN" && (
          <div className="chat-new-action">
            <button
              onClick={() => setShowNewConversation(true)}
              className="chat-new-button"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
              </svg>
              Nouvelle conversation
            </button>
          </div>
        )}

        {/* Conversation List */}
        <div className="chat-conversation-list">
          <ConversationList
            conversations={conversations.filter((conversation) =>
              conversation.participants.some((participant: { name?: string }) =>
                participant.name?.toLowerCase().includes(search.toLowerCase())
              )
            )}
            selectedId={selectedConversationId}
            currentUserId={user.id}
            onSelect={handleSelectConversation}
            onlineUsers={onlineUsers}
            loading={loading}
          />
        </div>
      </aside>

      {/* Main Chat Area */}
      <div className={`chat-main-panel ${selectedConversationId ? "chat-mobile-visible" : ""}`}>
        {selectedConversation ? (
          <ChatWindow
            key={selectedConversation.id}
            conversation={selectedConversation}
            currentUser={user}
            onBack={() => setSelectedConversationId(null)}
          />
        ) : (
          <div className="chat-empty-state">
            <svg className="w-16 h-16 mb-4 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
            </svg>
            <h2 className="text-xl font-medium mb-2">Sélectionnez une conversation</h2>
            <p className="text-sm">Choisissez une conversation dans la liste pour commencer à discuter</p>
          </div>
        )}
      </div>
    </div>
  );
}