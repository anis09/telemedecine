"use client";

import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useSocket } from "./SocketProvider";
import { MessageBubble } from "./MessageBubble";
import { MessageInput } from "./MessageInput";
import { TypingIndicator } from "./TypingIndicator";
import { useCall } from "./CallProvider";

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

interface User {
  id: string;
  name: string;
  role: "PATIENT" | "DOCTOR" | "ADMIN";
}

interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderRole: "PATIENT" | "DOCTOR" | "ADMIN";
  content: string;
  type: "TEXT" | "SYSTEM" | "FILE";
  readBy: string[];
  deliveredTo: string[];
  clientMessageId?: string;
  deliveryState?: "SENDING" | "SENT";
  createdAt: string;
  updatedAt: string;
}

interface ChatWindowProps {
  conversation: Conversation;
  currentUser: User;
  onBack: () => void;
}

function getOtherParticipant(conversation: Conversation, currentUserId: string) {
  return conversation.participants.find((p) => p.userId !== currentUserId);
}

function mergeMessages(existing: Message[], incoming: Message[]): Message[] {
  const merged = [...existing];
  for (const message of incoming) {
    const index = merged.findIndex((item) =>
      item.id === message.id ||
      (!!message.clientMessageId && item.clientMessageId === message.clientMessageId),
    );
    if (index >= 0) merged[index] = message;
    else merged.push(message);
  }
  return merged.sort((first, second) =>
    new Date(first.createdAt).getTime() - new Date(second.createdAt).getTime() ||
    first.id.localeCompare(second.id),
  );
}

function formatDate(dateString: string): string {
  try {
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return "Date inconnue";
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const msgDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    
    if (msgDate.getTime() === today.getTime()) return "Aujourd'hui";
    if (msgDate.getTime() === yesterday.getTime()) return "Hier";
    return date.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
  } catch {
    return "";
  }
}

export function ChatWindow({ conversation, currentUser, onBack }: ChatWindowProps) {
  const { 
    isConnected,
    joinConversation, 
    leaveConversation, 
    startTyping, 
    stopTyping,
    onMessage, 
    onMessageRead,
    onMessageDelivered,
    markDelivered,
    typingUsers,
    onlineUsers,
  } = useSocket();
  const { startCall: beginCall } = useCall();
  
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const otherParticipant = getOtherParticipant(conversation, currentUser.id);
  const typingUsersInConversation = typingUsers.get(conversation.id) || [];

  const normalizeMessage = useCallback((message: Message & { _id?: string; readBy?: string[] }) => ({
    ...message,
    id: String(message.id ?? message._id ?? ""),
    conversationId: String(message.conversationId),
    senderId: String(message.senderId),
    readBy: (message.readBy ?? []).map(String),
    deliveredTo: (message.deliveredTo ?? []).map(String),
    deliveryState: "SENT" as const,
  }), []);

  const markConversationRead = useCallback(async () => {
    const response = await fetch(`/api/chat/conversations/${conversation.id}/read`, { method: "POST" });
    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.error || "Impossible de marquer les messages comme lus.");
    }
  }, [conversation.id]);

  const safelyMarkConversationRead = useCallback(() => {
    void markConversationRead().catch((error) => console.error("Failed to mark messages as read:", error));
  }, [markConversationRead]);

  // Load initial messages
  useEffect(() => {
    let cancelled = false;
    const fetchMessages = async () => {
      try {
        const res = await fetch(`/api/chat/conversations/${conversation.id}/messages?limit=50`);
        const data = await res.json();
        if (!cancelled && res.ok && Array.isArray(data.messages)) {
          const fetchedMessages = data.messages
            .map(normalizeMessage)
            .filter((message: Message) => message.id);
          setMessages((previous) => mergeMessages(previous, fetchedMessages));
          await markConversationRead();
        }
      } catch (error) {
        console.error("Failed to fetch messages:", error);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void fetchMessages();
    return () => {
      cancelled = true;
    };
  }, [conversation.id, markConversationRead, normalizeMessage]);

  // Join conversation room
  useEffect(() => {
    if (!isConnected) return;
    joinConversation(conversation.id);
    return () => leaveConversation(conversation.id);
  }, [conversation.id, isConnected, joinConversation, leaveConversation]);

  // Listen for new messages
  useEffect(() => {
    const unsubscribe = onMessage((message) => {
      if (message.conversationId === conversation.id) {
        const normalized = normalizeMessage(message);
        if (!normalized.id) return;
        setMessages((previous) => mergeMessages(previous, [normalized]));
        if (normalized.senderId !== currentUser.id) {
          if (isConnected) markDelivered(normalized.id);
          if (document.visibilityState === "visible") safelyMarkConversationRead();
        }
      }
    });
    return unsubscribe;
  }, [onMessage, conversation.id, currentUser.id, isConnected, markDelivered, normalizeMessage, safelyMarkConversationRead]);

  // Listen for read receipts
  useEffect(() => {
    const unsubscribe = onMessageRead((data) => {
      if (data.conversationId === conversation.id) {
        const readById = String(data.readBy);
        setMessages((prev) =>
          prev.map((m) =>
            !m.readBy.some((id) => String(id) === readById) ? { ...m, readBy: [...m.readBy, readById] } : m
          )
        );
      }
    });
    return unsubscribe;
  }, [onMessageRead, conversation.id]);

  useEffect(() => {
    const unsubscribe = onMessageDelivered((data) => {
      if (data.conversationId !== conversation.id) return;
      setMessages((previous) => previous.map((message) =>
        message.id === data.messageId && !message.deliveredTo.includes(data.deliveredTo)
          ? { ...message, deliveredTo: [...message.deliveredTo, data.deliveredTo] }
          : message,
      ));
    });
    return unsubscribe;
  }, [onMessageDelivered, conversation.id]);

  useEffect(() => {
    if (!isConnected) return;
    for (const message of messages) {
      if (message.senderId !== currentUser.id && !message.deliveredTo.includes(currentUser.id)) {
        markDelivered(message.id);
      }
    }
  }, [currentUser.id, isConnected, markDelivered, messages]);

  // Scroll to bottom
  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  // Mark as read when window is focused
  useEffect(() => {
    const handleFocus = safelyMarkConversationRead;
    window.addEventListener("focus", handleFocus);
    return () => window.removeEventListener("focus", handleFocus);
  }, [safelyMarkConversationRead]);

  const handleSendMessage = useCallback(async (content: string, type: "TEXT" | "FILE", clientMessageId: string) => {
    if (!content.trim()) throw new Error("Le message ne peut pas être vide.");
    if (sending) throw new Error("Un message est déjà en cours d'envoi.");
    setSending(true);
    const now = new Date().toISOString();
    const optimisticMessage: Message = {
      id: `pending:${clientMessageId}`,
      conversationId: conversation.id,
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderRole: currentUser.role,
      content: content.trim(),
      type,
      readBy: [currentUser.id],
      deliveredTo: [],
      clientMessageId,
      deliveryState: "SENDING",
      createdAt: now,
      updatedAt: now,
    };
    setMessages((previous) => [
      ...previous.filter((message) => message.clientMessageId !== clientMessageId),
      optimisticMessage,
    ]);
    try {
      const response = await fetch(`/api/chat/conversations/${conversation.id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: content.trim(), type, clientMessageId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Impossible d'envoyer le message.");
      if (data.message) {
        const message = normalizeMessage(data.message);
        if (message.id) {
          setMessages((previous) => mergeMessages(previous, [message]));
        }
      }
    } catch (error) {
      setMessages((previous) => previous.filter((message) => message.clientMessageId !== clientMessageId));
      throw error;
    } finally {
      setSending(false);
    }
  }, [conversation.id, currentUser.id, currentUser.name, currentUser.role, sending, normalizeMessage]);

  const handleTyping = useCallback(() => {
    startTyping(conversation.id);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      stopTyping(conversation.id);
    }, 2000);
  }, [conversation.id, startTyping, stopTyping]);

  const startConversationCall = useCallback(async (kind: "VOICE" | "VIDEO") => {
    await beginCall(conversation.id, kind, otherParticipant?.name || "Consultation");
  }, [beginCall, conversation.id, otherParticipant?.name]);

  // Group messages by date
  const groupedMessages = useMemo(() => {
    const groups: Record<string, Message[]> = {};
    for (const message of messages) {
      const date = formatDate(message.createdAt);
      if (!groups[date]) groups[date] = [];
      groups[date].push(message);
    }
    return groups;
  }, [messages]);

  return (
    <div className="chat-conversation">
      {/* Chat Header */}
      <header className="chat-conversation-header">
        <div className="flex items-center gap-3">
          <button type="button" className="chat-back-button" onClick={onBack} aria-label="Retour aux conversations">←</button>
          <div className="relative">
            <div className="chat-person-avatar">
              {otherParticipant?.name?.[0]?.toUpperCase() || "U"}
            </div>
            {onlineUsers.has(otherParticipant?.userId || "") && (
              <span className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 border-2 border-white dark:border-gray-800 rounded-full" title="En ligne" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-semibold text-gray-900 dark:text-white truncate">
                {otherParticipant?.name || "Utilisateur"}
              </h2>
              {otherParticipant?.role && (
                <span className={`chat-role-badge ${
                  otherParticipant.role === "DOCTOR" ? "bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300" :
                  otherParticipant.role === "ADMIN" ? "bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-300" :
                  "bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300"
                }`}>
                  {otherParticipant.role === "DOCTOR" ? "Médecin" : otherParticipant.role === "ADMIN" ? "Admin" : "Patient"}
                </span>
              )}
            </div>
            <p className="chat-presence">
              {onlineUsers.has(otherParticipant?.userId || "") ? "En ligne" : "Hors ligne"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => void startConversationCall("VOICE")} className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50" title="Appel vocal" aria-label="Appel vocal">
              ☎
            </button>
            <button type="button" onClick={() => void startConversationCall("VIDEO")} className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50" title="Appel vidéo" aria-label="Appel vidéo">
              📹
            </button>
          </div>
        </div>
      </header>

      {/* Messages */}
      <div className="chat-history" role="log" aria-live="polite" aria-label="Messages">
        {loading ? (
          <div className="flex items-center justify-center h-full">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
          </div>
        ) : Object.keys(groupedMessages).length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-gray-400 dark:text-gray-500">
            <svg className="w-12 h-12 mb-3 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
            </svg>
            <p className="text-sm">Aucun message pour le moment</p>
            <p className="text-xs mt-1">Commencez la conversation !</p>
          </div>
        ) : (
          Object.entries(groupedMessages).map(([date, dayMessages]) => (
            <div key={date} className="flex flex-col gap-3">
              <div className="flex items-center justify-center">
                <span className="px-3 py-1 text-xs text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 rounded-full">
                  {date}
                </span>
              </div>
              {dayMessages.map((message, index) => {
                const isOwn = message.senderId === currentUser.id;
                const showAvatar = index === dayMessages.length - 1 || dayMessages[index + 1]?.senderId !== message.senderId;
                const showTail = !isOwn && showAvatar;
                
                // Use composite key to avoid duplicates across date groups
                const messageKey = `${date}-${message.id}`;
                
                return (
                  <MessageBubble
                    key={messageKey}
                    message={message}
                    isOwn={isOwn}
                    showAvatar={showAvatar}
                    showTail={showTail}
                    senderName={message.senderName}
                    readBy={message.readBy}
                    deliveredTo={message.deliveredTo}
                    recipientUserId={otherParticipant?.userId || ""}
                    deliveryState={message.deliveryState}
                  />
                );
              })}
            </div>
          ))
        )}

        {/* Typing Indicator */}
        {typingUsersInConversation.length > 0 && (
          <TypingIndicator users={typingUsersInConversation} />
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Message Input */}
      <MessageInput
        onSend={handleSendMessage}
        disabled={sending}
        onTyping={handleTyping}
      />
    </div>
  );
}