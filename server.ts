import { createServer } from "http";
import { parse } from "url";
import next from "next";
import { Types } from "mongoose";
import { Server as SocketIOServer, Socket } from "socket.io";
import { verifyAccessToken } from "./lib/tokens";
import { connectDB } from "./lib/mongodb";
import mongoose from "mongoose";
import User from "./models/User";
import ChatConversation from "./models/ChatConversation";
import ChatMessage from "./models/ChatMessage";
import Notification from "./models/Notification";
import { ChatError, markMessagesAsRead, sendMessage } from "./lib/chat/service";
import { setRealtimeServer } from "./lib/realtime";
import { PresenceRegistry } from "./lib/realtime/presence";
import { validateRuntimeConfig } from "./lib/runtime-config";

const dev = process.env.NODE_ENV !== "production";
const app = next({ dev });
const handle = app.getRequestHandler();

interface AuthenticatedSocket extends Socket {
  userId?: string;
  userRole?: "PATIENT" | "DOCTOR" | "ADMIN";
  userName?: string;
}

const presence = new PresenceRegistry();

validateRuntimeConfig();

function getCookie(cookieHeader: string | undefined, name: string): string | null {
  for (const pair of cookieHeader?.split(";") ?? []) {
    const separator = pair.indexOf("=");
    if (separator < 0 || pair.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(pair.slice(separator + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

async function getPresencePeers(userId: string): Promise<string[]> {
  const conversations = await ChatConversation.find({
    "participants.userId": userId,
    isActive: true,
  }).select("participants.userId").lean();
  return Array.from(new Set(
    conversations.flatMap((conversation) =>
      conversation.participants
        .map((participant) => participant.userId.toString())
        .filter((participantId) => participantId !== userId),
    ),
  ));
}

async function getConversationForParticipant(conversationId: string, userId: string) {
  if (!Types.ObjectId.isValid(conversationId)) return null;
  const conversation = await ChatConversation.findById(conversationId).lean();
  if (!conversation?.participants.some((participant) => participant.userId.toString() === userId)) {
    return null;
  }
  return conversation;
}

async function syncPresence(
  io: SocketIOServer,
  socket: AuthenticatedSocket,
  userId: string,
  becameOnline: boolean,
) {
  try {
    const peers = await getPresencePeers(userId);
    socket.emit("presence:snapshot", {
      userIds: peers.filter((peerId) => presence.isOnline(peerId)),
    });
    if (becameOnline) {
      for (const peerId of peers) {
        io.to(`user:${peerId}`).emit("user:online", { userId });
      }
    }
  } catch (error) {
    console.error("Failed to synchronize socket presence:", error);
    socket.emit("presence:error", { message: "Impossible de synchroniser les présences." });
  }
}

async function broadcastPresence(io: SocketIOServer, userId: string, event: "user:online" | "user:offline") {
  try {
    const peers = await getPresencePeers(userId);
    for (const peerId of peers) {
      io.to(`user:${peerId}`).emit(event, { userId });
    }
  } catch (error) {
    console.error(`Failed to broadcast ${event}:`, error);
  }
}

async function authenticateSocket(socket: AuthenticatedSocket, token: string): Promise<boolean> {
  try {
    const payload = verifyAccessToken(token);
    if (!payload) return false;
    
    await connectDB();
    const user = await User.findOne({ _id: payload.sub, isActive: true }).select("name role").lean();
    if (!user) return false;
    
    socket.userId = user._id.toString();
    socket.userRole = user.role;
    socket.userName = user.name;
    return true;
  } catch {
    return false;
  }
}

app.prepare().then(() => {
  const server = createServer((req, res) => {
    const parsedUrl = parse(req.url!, true);
    handle(req, res, parsedUrl);
  });

  const io = new SocketIOServer(server, {
    cors: {
      origin: (origin, callback) => {
        const allowed = (process.env.ALLOWED_SOCKET_ORIGINS ||
          process.env.NEXT_PUBLIC_APP_URL ||
          process.env.APP_URL ||
          "http://localhost:3000")
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean);
        callback(null, !origin || allowed.includes(origin));
      },
      methods: ["GET", "POST"],
      credentials: true,
    },
  });
  setRealtimeServer(io);

  io.use(async (socket: AuthenticatedSocket, next) => {
    const token = getCookie(socket.handshake.headers.cookie, "access_token");
    
    if (!token) {
      return next(new Error("Authentication required"));
    }
    
    const authenticated = await authenticateSocket(socket, token);
    if (!authenticated) {
      return next(new Error("Invalid token"));
    }
    
    next();
  });

  io.on("connection", (socket: AuthenticatedSocket) => {
    const userId = socket.userId;
    if (!userId) {
      socket.disconnect(true);
      return;
    }

    console.log(`User connected: ${socket.userName} (${userId})`);
    const becameOnline = presence.connect(userId, socket.id);
    socket.join(`user:${userId}`);
    void syncPresence(io, socket, userId, becameOnline);

    // Join user to their conversation rooms
    socket.on("conversation:join", async (conversationId: string) => {
      try {
        const conversation = await getConversationForParticipant(conversationId, userId);
        if (!conversation) {
          socket.emit("error", { message: "Conversation introuvable ou non autorisée." });
          return;
        }

        socket.join(`conversation:${conversationId}`);
        for (const participant of conversation.participants) {
          const peerId = participant.userId.toString();
          if (peerId === userId) continue;
          socket.emit(presence.isOnline(peerId) ? "user:online" : "user:offline", { userId: peerId });
        }
      } catch (error) {
        console.error("Failed to join conversation room:", error);
        socket.emit("error", { message: "Impossible de rejoindre la conversation." });
      }
    });

    socket.on("conversation:leave", (conversationId: string) => {
      socket.leave(`conversation:${conversationId}`);
    });

    socket.on("message:send", async (
      data: { conversationId: string; content: string; type?: "TEXT" | "FILE"; clientMessageId?: string },
      acknowledge?: (result: { ok: boolean; message?: unknown; error?: string }) => void,
    ) => {
      try {
        if (
          !data ||
          typeof data.conversationId !== "string" ||
          typeof data.content !== "string" ||
          !data.content.trim() ||
          data.content.trim().length > 5000 ||
          (data.type && !["TEXT", "FILE"].includes(data.type)) ||
          (data.clientMessageId !== undefined && typeof data.clientMessageId !== "string")
        ) {
          acknowledge?.({ ok: false, error: "Message invalide." });
          return;
        }
        if (!socket.userRole || !socket.userName) {
          acknowledge?.({ ok: false, error: "Session socket invalide." });
          return;
        }
        const message = await sendMessage(
          { id: userId, name: socket.userName, role: socket.userRole },
          data.conversationId,
          data.content,
          data.type || "TEXT",
          data.clientMessageId,
        );
        acknowledge?.({ ok: true, message });
      } catch (error) {
        console.error("Error sending message:", error);
        acknowledge?.({
          ok: false,
          error: error instanceof ChatError ? error.message : "Impossible d'envoyer le message.",
        });
      }
    });

    socket.on("message:delivered", async (data: { messageId: string }) => {
      try {
        if (!data?.messageId || !Types.ObjectId.isValid(data.messageId)) return;
        const message = await ChatMessage.findById(data.messageId).lean();
        if (!message || message.senderId.toString() === userId) return;

        const conversation = await getConversationForParticipant(
          message.conversationId.toString(),
          userId,
        );
        if (!conversation) return;

        const update = await ChatMessage.updateOne(
          { _id: message._id, deliveredTo: { $ne: userId } },
          { $addToSet: { deliveredTo: userId } },
        );
        if (update.modifiedCount > 0) {
          io.to(`user:${message.senderId.toString()}`).emit("message:delivered", {
            messageId: String(message._id),
            conversationId: message.conversationId.toString(),
            deliveredTo: userId,
          });
        }
      } catch (error) {
        console.error("Failed to record message delivery:", error);
      }
    });

    socket.on("message:read", async (
      data: { conversationId: string },
      acknowledge?: (result: { ok: boolean; error?: string }) => void,
    ) => {
      try {
        if (!socket.userRole || !socket.userName) throw new ChatError("Session socket invalide.", "UNAUTHENTICATED");
        await markMessagesAsRead(
          { id: userId, name: socket.userName, role: socket.userRole },
          data?.conversationId,
        );
        acknowledge?.({ ok: true });
      } catch (error) {
        console.error("Error marking messages as read:", error);
        acknowledge?.({
          ok: false,
          error: error instanceof ChatError ? error.message : "Impossible de marquer les messages comme lus.",
        });
      }
    });

    // Typing indicators
    socket.on("typing:start", async (data: { conversationId: string }) => {
      try {
        if (!data?.conversationId || !socket.userName) return;
        const conversation = await getConversationForParticipant(data.conversationId, userId);
        if (!conversation) return;
        socket.to(`conversation:${data.conversationId}`).emit("typing:start", {
          conversationId: data.conversationId,
          userId,
          userName: socket.userName,
        });
      } catch (error) {
        console.error("Failed to broadcast typing status:", error);
      }
    });

    socket.on("typing:stop", async (data: { conversationId: string }) => {
      try {
        if (!data?.conversationId) return;
        const conversation = await getConversationForParticipant(data.conversationId, userId);
        if (!conversation) return;
        socket.to(`conversation:${data.conversationId}`).emit("typing:stop", {
          conversationId: data.conversationId,
          userId,
        });
      } catch (error) {
        console.error("Failed to broadcast typing status:", error);
      }
    });

    // Mark notification as read
    socket.on("notification:read", async (data: { notificationId: string }) => {
      try {
        await Notification.findOneAndUpdate(
          { _id: data.notificationId, userId: socket.userId },
          { read: true, readAt: new Date() },
        );
      } catch (error) {
        console.error("Error marking notification as read:", error);
      }
    });

    socket.on("disconnect", () => {
      console.log(`User disconnected: ${socket.userName} (${userId})`);
      if (presence.disconnect(userId, socket.id)) {
        void broadcastPresence(io, userId, "user:offline");
      }
    });
  });

  const PORT = process.env.PORT || 3000;
  server.listen(PORT, () => {
    console.log(`> Ready on http://localhost:${PORT} with Socket.io`);
  });

  // Arrêt propre : fermer Socket.io, le serveur HTTP et MongoDB avant de quitter.
  async function gracefulShutdown(signal: string) {
    console.log(`\n${signal} reçu : arrêt propre du serveur...`);
    try {
      // 1. Arrêter d'accepter de nouvelles connexions Socket.IO
      io.close();
      console.log("  Socket.IO server fermé.");

      // 2. Fermer le serveur HTTP
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      console.log("  Serveur HTTP fermé.");

      // 3. Déconnecter MongoDB
      await mongoose.disconnect();
      console.log("  MongoDB déconnecté.");

      console.log("  Arrêt propre terminé.");
      process.exit(0);
    } catch (error) {
      console.error("Erreur lors de l'arrêt propre :", error);
      process.exit(1);
    }
  }

  process.on("SIGTERM", () => void gracefulShutdown("SIGTERM"));
  process.on("SIGINT", () => void gracefulShutdown("SIGINT"));
});