"use client";

import { createContext, useContext, useEffect, useRef, useState, useCallback, ReactNode } from "react";
import { io, Socket } from "socket.io-client";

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
  createdAt: string;
  updatedAt: string;
}

interface Conversation {
  id: string;
  unreadCount?: number;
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

interface Notification {
  id: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  data?: Record<string, unknown>;
  read: boolean;
  readAt?: string;
  createdAt: string;
  updatedAt: string;
}

interface TypingUser {
  userId: string;
  userName: string;
}

interface IncomingCall {
  callId: string;
  conversationId: string;
  roomName: string;
  kind: "VOICE" | "VIDEO";
  initiatorName: string;
  expiresAt: string;
}

interface PendingMessage {
  conversationId: string;
  content: string;
  type: "TEXT" | "FILE";
  clientMessageId: string;
  resolve: (value: Message) => void;
  reject: (reason?: Error) => void;
}

interface SocketContextType {
  socket: Socket | null;
  isConnected: boolean;
  onlineUsers: Set<string>;
  typingUsers: Map<string, TypingUser[]>; // conversationId -> typing users
  joinConversation: (conversationId: string) => void;
  leaveConversation: (conversationId: string) => void;
  sendMessage: (conversationId: string, content: string, type: "TEXT" | "FILE", clientMessageId: string) => Promise<Message>;
  markDelivered: (messageId: string) => void;
  markAsRead: (conversationId: string) => void;
  startTyping: (conversationId: string) => void;
  stopTyping: (conversationId: string) => void;
  markNotificationRead: (notificationId: string) => void;
  onMessage: (callback: (message: Message) => void) => () => void;
  onConversationUpdate: (callback: (data: Partial<Conversation> & { conversationId: string }) => void) => () => void;
  onTypingStart: (callback: (data: { conversationId: string; userId: string; userName: string }) => void) => () => void;
  onTypingStop: (callback: (data: { conversationId: string; userId: string }) => void) => void;
  onNotification: (callback: (notification: Notification) => void) => () => void;
  onUserOnline: (callback: (userId: string) => void) => () => void;
  onUserOffline: (callback: (userId: string) => void) => () => void;
  onMessageRead: (callback: (data: { conversationId: string; readBy: string; readAt: string }) => void) => () => void;
  onMessageDelivered: (callback: (data: { messageId: string; conversationId: string; deliveredTo: string }) => void) => () => void;
  onCallIncoming: (callback: (data: IncomingCall) => void) => () => void;
  onCallAccepted: (callback: (data: { callId: string; roomName: string }) => void) => () => void;
  onCallRejected: (callback: (data: { callId: string }) => void) => () => void;
  onCallEnded: (callback: (data: { callId: string }) => void) => () => void;
  onAvailabilityUpdate: (callback: (data: { doctorId: string; date: string; time: string; state: "AVAILABLE" | "BOOKED" }) => void) => () => void;
}

const SocketContext = createContext<SocketContextType | null>(null);

export function SocketProvider({ children, user }: { children: ReactNode; user: User }) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState<Set<string>>(new Set());
  const [typingUsers, setTypingUsers] = useState<Map<string, TypingUser[]>>(new Map());

  // Dedicated ref holding the active Socket.IO instance. This is the source of
  // truth for the socket; React state (socket) is only derived for consumers.
  const socketRef = useRef<Socket | null>(null);
  const isAuthenticated = !!user.id;

  const messageCallbacks = useRef<Set<(message: Message) => void>>(new Set());
  const conversationUpdateCallbacks = useRef<Set<(data: Partial<Conversation> & { conversationId: string }) => void>>(new Set());
  const typingStartCallbacks = useRef<Set<(data: { conversationId: string; userId: string; userName: string }) => void>>(new Set());
  const typingStopCallbacks = useRef<Set<(data: { conversationId: string; userId: string }) => void>>(new Set());
  const notificationCallbacks = useRef<Set<(notification: Notification) => void>>(new Set());
  const userOnlineCallbacks = useRef<Set<(userId: string) => void>>(new Set());
  const userOfflineCallbacks = useRef<Set<(userId: string) => void>>(new Set());
  const messageReadCallbacks = useRef<Set<(data: { conversationId: string; readBy: string; readAt: string }) => void>>(new Set());
  const messageDeliveredCallbacks = useRef<Set<(data: { messageId: string; conversationId: string; deliveredTo: string }) => void>>(new Set());
  const callIncomingCallbacks = useRef<Set<(data: IncomingCall) => void>>(new Set());
  const callAcceptedCallbacks = useRef<Set<(data: { callId: string; roomName: string }) => void>>(new Set());
  const callRejectedCallbacks = useRef<Set<(data: { callId: string }) => void>>(new Set());
  const callEndedCallbacks = useRef<Set<(data: { callId: string }) => void>>(new Set());
  const availabilityUpdateCallbacks = useRef<Set<(data: { doctorId: string; date: string; time: string; state: "AVAILABLE" | "BOOKED" }) => void>>(new Set());

  // File d'attente des messages envoyés alors que le socket est déconnecté.
  const pendingMessages = useRef<Map<string, PendingMessage>>(new Map());

  const flushPending = useCallback(() => {
    const sock = socketRef.current;
    if (!sock) return;
    const queue = Array.from(pendingMessages.current.values());
    pendingMessages.current.clear();
    for (const pending of queue) {
      sock.emit("message:send", {
        conversationId: pending.conversationId,
        content: pending.content,
        type: pending.type,
        clientMessageId: pending.clientMessageId,
      }, (result: { ok: boolean; message?: Message; error?: string }) => {
        if (result?.ok && result.message) pending.resolve(result.message);
        else pending.reject(new Error(result?.error || "Impossible d'envoyer le message."));
      });
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      const sock = socketRef.current;
      if (sock) {
        socketRef.current = null;
        sock.removeAllListeners();
        sock.close();
      }
      // Wrap in setTimeout to avoid setState-in-effect during effect execution.
      setTimeout(() => {
        setSocket(null);
        setIsConnected(false);
        setOnlineUsers(new Set());
        pendingMessages.current.clear();
      }, 0);
      return;
    }

    // Only create a new socket if there isn't already one owned by this effect.
    if (socketRef.current) return;

    const newSocket = io(process.env.NEXT_PUBLIC_APP_URL || undefined, {
      withCredentials: true,
      transports: ["websocket", "polling"],
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 10000,
    });

    socketRef.current = newSocket;

    // Expose the socket to consumers once it is created.
    setSocket(newSocket);

    newSocket.on("connect", () => {
      console.log("SocketProvider: Connected");
      setIsConnected(true);
      flushPending();
    });

    newSocket.on("disconnect", (reason) => {
      console.log("SocketProvider: Disconnected:", reason);
      setIsConnected(false);
      setOnlineUsers(new Set());
      // socketRef.current is intentionally NOT nulled here: Socket.IO may be
      // in the middle of an automatic reconnection. Nullling it would cause
      // the effect to create a duplicate socket on the next render.
    });

    newSocket.on("reconnecting", (attemptNumber) => {
      console.log(`SocketProvider: Reconnecting (attempt ${attemptNumber})`);
      setIsConnected(false);
    });

    newSocket.on("reconnect_failed", () => {
      console.error("SocketProvider: Reconnection failed after max attempts");
      setIsConnected(false);
      socketRef.current = null;
      setTimeout(() => setSocket(null), 0);
    });

    newSocket.on("connect_error", (error) => {
      console.error("SocketProvider: Connection error:", error.message, error.data);
      setIsConnected(false);
    });

    newSocket.on("presence:error", (error: { message: string }) => {
      console.error("SocketProvider: Presence synchronization failed:", error.message);
    });

    newSocket.on("presence:snapshot", (data: { userIds: string[] }) => {
      setOnlineUsers(new Set(data.userIds.map(String)));
    });

    newSocket.on("user:online", (data: { userId: string }) => {
      setOnlineUsers((prev) => new Set([...prev, data.userId]));
      userOnlineCallbacks.current.forEach((cb) => cb(data.userId));
    });

    newSocket.on("user:offline", (data: { userId: string }) => {
      setOnlineUsers((prev) => {
        const next = new Set(prev);
        next.delete(data.userId);
        return next;
      });
      userOfflineCallbacks.current.forEach((cb) => cb(data.userId));
    });

    newSocket.on("message:new", (message: Message) => {
      messageCallbacks.current.forEach((cb) => cb(message));
    });

    newSocket.on("conversation:updated", (data: Partial<Conversation> & { conversationId: string }) => {
      conversationUpdateCallbacks.current.forEach((cb) => cb(data));
    });

    newSocket.on("typing:start", (data: { conversationId: string; userId: string; userName: string }) => {
      setTypingUsers((prev) => {
        const next = new Map(prev);
        const users = next.get(data.conversationId) || [];
        if (!users.some((u) => u.userId === data.userId)) {
          next.set(data.conversationId, [...users, { userId: data.userId, userName: data.userName }]);
        }
        return next;
      });
      typingStartCallbacks.current.forEach((cb) => cb(data));
    });

    newSocket.on("typing:stop", (data: { conversationId: string; userId: string }) => {
      setTypingUsers((prev) => {
        const next = new Map(prev);
        const users = next.get(data.conversationId) || [];
        next.set(data.conversationId, users.filter((u) => u.userId !== data.userId));
        return next;
      });
      typingStopCallbacks.current.forEach((cb) => cb(data));
    });

    newSocket.on("notification:new", (notification: Notification) => {
      notificationCallbacks.current.forEach((cb) => cb(notification));
    });

    newSocket.on("message:read", (data: { conversationId: string; readBy: string; readAt: string }) => {
      messageReadCallbacks.current.forEach((cb) => cb(data));
    });

    newSocket.on("message:delivered", (data: { messageId: string; conversationId: string; deliveredTo: string }) => {
      messageDeliveredCallbacks.current.forEach((cb) => cb(data));
    });

    newSocket.on("call:incoming", (data: IncomingCall) => {
      callIncomingCallbacks.current.forEach((callback) => callback(data));
    });

    newSocket.on("call:accepted", (data: { callId: string; roomName: string }) => {
      callAcceptedCallbacks.current.forEach((callback) => callback(data));
    });

    newSocket.on("call:rejected", (data: { callId: string }) => {
      callRejectedCallbacks.current.forEach((callback) => callback(data));
    });

    newSocket.on("call:ended", (data: { callId: string }) => {
      callEndedCallbacks.current.forEach((callback) => callback(data));
    });

    newSocket.on("availability:updated", (data: { doctorId: string; date: string; time: string; state: "AVAILABLE" | "BOOKED" }) => {
      availabilityUpdateCallbacks.current.forEach((callback) => callback(data));
    });

    return () => {
      const sock = socketRef.current;
      if (sock) {
        socketRef.current = null;
        sock.removeAllListeners();
        sock.close();
      }
      setTimeout(() => {
        setSocket(null);
        setIsConnected(false);
        setOnlineUsers(new Set());
      }, 0);
    };
  }, [user.id, isAuthenticated, flushPending]);

  const joinConversation = useCallback((conversationId: string) => {
    socketRef.current?.emit("conversation:join", conversationId);
  }, []);

  const leaveConversation = useCallback((conversationId: string) => {
    socketRef.current?.emit("conversation:leave", conversationId);
  }, []);

  const sendMessage = useCallback((conversationId: string, content: string, type: "TEXT" | "FILE", clientMessageId: string) => {
    return new Promise<Message>((resolve, reject) => {
      const sock = socketRef.current;
      if (sock?.connected) {
        sock.emit("message:send", { conversationId, content, type, clientMessageId }, (result: { ok: boolean; message?: Message; error?: string }) => {
          if (result?.ok && result.message) resolve(result.message);
          else reject(new Error(result?.error || "Impossible d'envoyer le message."));
        });
      } else {
        // Mettre en file d'attente pour envoi à la reconnexion.
        pendingMessages.current.set(clientMessageId, { conversationId, content, type, clientMessageId, resolve, reject });
        if (!isConnected) {
          reject(new Error("La connexion temps réel est indisponible. Le message sera envoyé à la reconnexion."));
        }
      }
    });
  }, [isConnected]);

  const markDelivered = useCallback((messageId: string) => {
    socketRef.current?.emit("message:delivered", { messageId });
  }, []);

  const markAsRead = useCallback((conversationId: string) => {
    socketRef.current?.emit("message:read", { conversationId });
  }, []);

  const startTyping = useCallback((conversationId: string) => {
    socketRef.current?.emit("typing:start", { conversationId });
  }, []);

  const stopTyping = useCallback((conversationId: string) => {
    socketRef.current?.emit("typing:stop", { conversationId });
  }, []);

  const markNotificationRead = useCallback((notificationId: string) => {
    socketRef.current?.emit("notification:read", { notificationId });
  }, []);

  const onMessage = useCallback((callback: (message: Message) => void) => {
    messageCallbacks.current.add(callback);
    return () => messageCallbacks.current.delete(callback);
  }, []);

  const onConversationUpdate = useCallback((callback: (data: Partial<Conversation> & { conversationId: string }) => void) => {
    conversationUpdateCallbacks.current.add(callback);
    return () => conversationUpdateCallbacks.current.delete(callback);
  }, []);

  const onTypingStart = useCallback((callback: (data: { conversationId: string; userId: string; userName: string }) => void) => {
    typingStartCallbacks.current.add(callback);
    return () => typingStartCallbacks.current.delete(callback);
  }, []);

  const onTypingStop = useCallback((callback: (data: { conversationId: string; userId: string }) => void) => {
    typingStopCallbacks.current.add(callback);
    return () => typingStopCallbacks.current.delete(callback);
  }, []);

  const onNotification = useCallback((callback: (notification: Notification) => void) => {
    notificationCallbacks.current.add(callback);
    return () => notificationCallbacks.current.delete(callback);
  }, []);

  const onUserOnline = useCallback((callback: (userId: string) => void) => {
    userOnlineCallbacks.current.add(callback);
    return () => userOnlineCallbacks.current.delete(callback);
  }, []);

  const onUserOffline = useCallback((callback: (userId: string) => void) => {
    userOfflineCallbacks.current.add(callback);
    return () => userOfflineCallbacks.current.delete(callback);
  }, []);

  const onMessageRead = useCallback((callback: (data: { conversationId: string; readBy: string; readAt: string }) => void) => {
    messageReadCallbacks.current.add(callback);
    return () => messageReadCallbacks.current.delete(callback);
  }, []);

  const onMessageDelivered = useCallback((callback: (data: { messageId: string; conversationId: string; deliveredTo: string }) => void) => {
    messageDeliveredCallbacks.current.add(callback);
    return () => messageDeliveredCallbacks.current.delete(callback);
  }, []);

  const onCallIncoming = useCallback((callback: (data: IncomingCall) => void) => {
    callIncomingCallbacks.current.add(callback);
    return () => callIncomingCallbacks.current.delete(callback);
  }, []);

  const onCallAccepted = useCallback((callback: (data: { callId: string; roomName: string }) => void) => {
    callAcceptedCallbacks.current.add(callback);
    return () => callAcceptedCallbacks.current.delete(callback);
  }, []);

  const onCallRejected = useCallback((callback: (data: { callId: string }) => void) => {
    callRejectedCallbacks.current.add(callback);
    return () => callRejectedCallbacks.current.delete(callback);
  }, []);

  const onCallEnded = useCallback((callback: (data: { callId: string }) => void) => {
    callEndedCallbacks.current.add(callback);
    return () => callEndedCallbacks.current.delete(callback);
  }, []);

  const onAvailabilityUpdate = useCallback((callback: (data: { doctorId: string; date: string; time: string; state: "AVAILABLE" | "BOOKED" }) => void) => {
    availabilityUpdateCallbacks.current.add(callback);
    return () => availabilityUpdateCallbacks.current.delete(callback);
  }, []);

  const value: SocketContextType = {
    socket,
    isConnected,
    onlineUsers,
    typingUsers,
    joinConversation,
    leaveConversation,
    sendMessage,
    markDelivered,
    markAsRead,
    startTyping,
    stopTyping,
    markNotificationRead,
    onMessage,
    onConversationUpdate,
    onTypingStart,
    onTypingStop,
    onNotification,
    onUserOnline,
    onUserOffline,
    onMessageRead,
    onMessageDelivered,
    onCallIncoming,
    onCallAccepted,
    onCallRejected,
    onCallEnded,
    onAvailabilityUpdate,
  };

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
}

export function useSocket() {
  const context = useContext(SocketContext);
  if (!context) {
    const defaultContext: SocketContextType = {
      socket: null,
      isConnected: false,
      onlineUsers: new Set<string>(),
      typingUsers: new Map<string, TypingUser[]>(),
      joinConversation: () => {},
      leaveConversation: () => {},
      sendMessage: async () => { throw new Error("La connexion temps réel est indisponible."); },
      markDelivered: () => {},
      markAsRead: () => {},
      startTyping: () => {},
      stopTyping: () => {},
      markNotificationRead: () => {},
      onMessage: () => () => {},
      onConversationUpdate: () => () => {},
      onTypingStart: () => () => {},
      onTypingStop: () => () => {},
      onNotification: () => () => {},
      onUserOnline: () => () => {},
      onUserOffline: () => () => {},
      onMessageRead: () => () => {},
      onMessageDelivered: () => () => {},
      onCallIncoming: () => () => {},
      onCallAccepted: () => () => {},
      onCallRejected: () => () => {},
      onCallEnded: () => () => {},
      onAvailabilityUpdate: () => () => {},
    };
    return defaultContext;
  }
  return context;
}
