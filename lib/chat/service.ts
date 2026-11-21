import { connectDB } from "@/lib/mongodb";
import ChatConversation from "@/models/ChatConversation";
import ChatMessage from "@/models/ChatMessage";
import Notification from "@/models/Notification";
import User from "@/models/User";
import { default as Appointment } from "@/models/Appointment";
import DoctorProfile from "@/models/DoctorProfile";
import { Types } from "mongoose";
import { emitToUser } from "@/lib/realtime";

export interface Actor {
  id: string;
  name: string;
  role: "PATIENT" | "DOCTOR" | "ADMIN";
}

export interface ConversationWithMessages {
  id: string;
  participants: Array<{
    userId: string;
    role: string;
    unreadCount: number;
    lastReadAt: Date | null;
    name?: string;
  }>;
  appointmentId?: string;
  subject?: string;
  lastMessageAt: Date;
  lastMessagePreview: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  messages?: ChatMessageDoc[];
}

export interface ChatMessageDoc {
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
  createdAt: Date;
  updatedAt: Date;
}

type StoredChatMessage = {
  _id?: unknown;
  id?: unknown;
  conversationId: unknown;
  senderId: unknown;
  senderName: string;
  senderRole: "PATIENT" | "DOCTOR" | "ADMIN";
  content: string;
  type: "TEXT" | "SYSTEM" | "FILE";
  readBy?: unknown[];
  deliveredTo?: unknown[];
  clientMessageId?: string;
  createdAt: Date;
  updatedAt: Date;
};

function toChatMessageDTO(message: StoredChatMessage): ChatMessageDoc {
  return {
    id: String(message._id ?? message.id),
    conversationId: String(message.conversationId),
    senderId: String(message.senderId),
    senderName: message.senderName,
    senderRole: message.senderRole,
    content: message.content,
    type: message.type,
    readBy: (message.readBy ?? []).map(String),
    deliveredTo: (message.deliveredTo ?? []).map(String),
    clientMessageId: message.clientMessageId,
    createdAt: message.createdAt,
    updatedAt: message.updatedAt,
  };
}

export interface NotificationDoc {
  id: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  data?: Record<string, unknown>;
  read: boolean;
  readAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export class ChatError extends Error {
  constructor(
    message: string,
    public code: "VALIDATION" | "FORBIDDEN" | "NOT_FOUND" | "UNAUTHENTICATED" | "CONFLICT",
  ) {
    super(message);
    this.name = "ChatError";
  }
}

function requireActor(actor: Actor | null | undefined): Actor {
  if (!actor?.id || !actor.role || !actor.name) {
    throw new ChatError("Vous devez être connecté.", "UNAUTHENTICATED");
  }
  return actor;
}

async function getUserById(userId: string) {
  await connectDB();
  return User.findById(userId).lean();
}

async function canUserChatWith(actor: Actor, targetUserId: string): Promise<boolean> {
  await connectDB();
  
  // Admin can chat with anyone
  if (actor.role === "ADMIN") return true;
  
  const targetUser = await User.findOne({ _id: targetUserId, isActive: true }).lean();
  if (!targetUser) return false;
  
  // Patients can chat with their doctors (who have accepted appointments)
  if (actor.role === "PATIENT" && targetUser.role === "DOCTOR") {
    const profile = await DoctorProfile.findOne({
      userId: targetUserId,
      verificationStatus: "APPROVED",
      verified: true,
    }).lean();
    if (!profile) return false;
    const appointment = await Appointment.findOne({
      patientId: actor.id,
      doctorId: targetUserId,
      status: { $in: ["ACCEPTED", "DONE"] },
    }).lean();
    return !!appointment;
  }
  
  // Doctors can chat with their patients (who have accepted appointments)
  if (actor.role === "DOCTOR" && targetUser.role === "PATIENT") {
    const profile = await DoctorProfile.findOne({
      userId: actor.id,
      verificationStatus: "APPROVED",
      verified: true,
    }).lean();
    if (!profile) return false;
    const appointment = await Appointment.findOne({
      doctorId: actor.id,
      patientId: targetUserId,
      status: { $in: ["ACCEPTED", "DONE"] },
    }).lean();
    return !!appointment;
  }
  
  return false;
}

export async function getOrCreateConversation(
  actor: Actor,
  targetUserId: string,
  appointmentId?: string,
  subject?: string,
): Promise<ConversationWithMessages> {
  const user = requireActor(actor);
  if (!Types.ObjectId.isValid(targetUserId)) {
    throw new ChatError("Utilisateur cible invalide.", "VALIDATION");
  }
  if (subject && subject.length > 200) {
    throw new ChatError("Le sujet ne doit pas dépasser 200 caractères.", "VALIDATION");
  }
  if (appointmentId && !Types.ObjectId.isValid(appointmentId)) {
    throw new ChatError("Rendez-vous invalide.", "VALIDATION");
  }
  
  if (!await canUserChatWith(user, targetUserId)) {
    throw new ChatError("Vous n'êtes pas autorisé à discuter avec cet utilisateur.", "FORBIDDEN");
  }
  
  await connectDB();
  
  // Check if conversation already exists
  let conversation = await ChatConversation.findOne({
    "participants.userId": { $all: [user.id, targetUserId] },
    ...(appointmentId ? { appointmentId } : {}),
  }).lean();
  
  if (!conversation) {
    const targetUser = await getUserById(targetUserId);
    if (!targetUser) {
      throw new ChatError("Utilisateur introuvable.", "NOT_FOUND");
    }
    
    conversation = await ChatConversation.create({
      participants: [
        { userId: user.id, role: user.role, unreadCount: 0 },
        { userId: targetUserId, role: targetUser.role, unreadCount: 0 },
      ],
      appointmentId,
      subject,
      lastMessageAt: new Date(),
      lastMessagePreview: "",
    });
  }
  
  return conversation as unknown as ConversationWithMessages;
}

export async function getConversations(actor: Actor): Promise<ConversationWithMessages[]> {
  const user = requireActor(actor);
  await connectDB();
  
  const conversations = await ChatConversation.find({
    "participants.userId": user.id,
    isActive: true,
  })
    .sort({ lastMessageAt: -1 })
    .lean();
  
  // Populate last message for each conversation
  const conversationIds = conversations.map((c) => c._id);
  const lastMessages = await ChatMessage.find({
    conversationId: { $in: conversationIds },
  })
    .sort({ createdAt: -1 })
    .lean();
  
  const lastMessageMap = new Map<string, ChatMessageDoc>();
  for (const msg of lastMessages) {
    if (!lastMessageMap.has(msg.conversationId.toString())) {
      lastMessageMap.set(msg.conversationId.toString(), msg as unknown as ChatMessageDoc);
    }
  }
  
  // Get all participant user IDs to fetch names
  const allParticipantIds = new Set<string>();
  for (const c of conversations) {
    for (const p of c.participants) {
      allParticipantIds.add(p.userId.toString());
    }
  }
  const users = await User.find({ _id: { $in: Array.from(allParticipantIds) } }, { name: 1 }).lean();
  const userMap = new Map(users.map((u) => [u._id.toString(), u.name]));
  
  return conversations.map((c) => {
    const lastMsg = lastMessageMap.get(c._id.toString());
    const participant = c.participants.find((p) => p.userId.toString() === user.id);
    return {
      ...c,
      id: c._id.toString(),
      lastMessagePreview: lastMsg?.content || "",
      lastMessageAt: lastMsg?.createdAt || c.lastMessageAt,
      unreadCount: participant?.unreadCount || 0,
      participants: c.participants.map((p) => ({
        ...p,
        userId: p.userId.toString(),
        name: userMap.get(p.userId.toString()) || "Utilisateur",
      })),
    } as ConversationWithMessages;
  });
}

export async function getConversationMessages(
  actor: Actor,
  conversationId: string,
  limit = 50,
  before?: Date,
): Promise<ChatMessageDoc[]> {
  const user = requireActor(actor);
  if (!Types.ObjectId.isValid(conversationId)) {
    throw new ChatError("Conversation invalide.", "VALIDATION");
  }
  const safeLimit = Math.min(Math.max(Number.isFinite(limit) ? limit : 50, 1), 100);
  await connectDB();
  
  const conversation = await ChatConversation.findById(conversationId).lean();
  if (!conversation) {
    throw new ChatError("Conversation introuvable.", "NOT_FOUND");
  }
  
  const isParticipant = conversation.participants.some(
    (p) => p.userId.toString() === user.id,
  );
  if (!isParticipant) {
    throw new ChatError("Vous n'êtes pas participant à cette conversation.", "FORBIDDEN");
  }
  
  const query: Record<string, unknown> = { conversationId };
  if (before) {
    query.createdAt = { $lt: before };
  }
  
  const messages = await ChatMessage.find(query)
    .sort({ createdAt: -1 })
    .limit(safeLimit)
    .lean();
  
  return messages.reverse().map((message) => toChatMessageDTO(message as unknown as StoredChatMessage));
}

export async function sendMessage(
  actor: Actor,
  conversationId: string,
  content: string,
  type: "TEXT" | "FILE" = "TEXT",
  clientMessageId?: string,
): Promise<ChatMessageDoc> {
  const user = requireActor(actor);
  if (!Types.ObjectId.isValid(conversationId)) {
    throw new ChatError("Conversation invalide.", "VALIDATION");
  }
  const trimmed = content.trim();
  if (!trimmed) throw new ChatError("Le message ne peut pas être vide.", "VALIDATION");
  if (trimmed.length > 5000) throw new ChatError("Le message ne doit pas dépasser 5000 caractères.", "VALIDATION");
  if (!["TEXT", "FILE"].includes(type)) {
    throw new ChatError("Type de message invalide.", "VALIDATION");
  }
  if (clientMessageId !== undefined && (
    typeof clientMessageId !== "string" ||
    clientMessageId.length < 1 ||
    clientMessageId.length > 128 ||
    !/^[a-zA-Z0-9._:-]+$/.test(clientMessageId)
  )) {
    throw new ChatError("Identifiant de message invalide.", "VALIDATION");
  }
  await connectDB();
  
  const conversation = await ChatConversation.findById(conversationId).lean();
  if (!conversation) {
    throw new ChatError("Conversation introuvable.", "NOT_FOUND");
  }
  
  const isParticipant = conversation.participants.some(
    (p) => p.userId.toString() === user.id,
  );
  if (!isParticipant) {
    throw new ChatError("Vous n'êtes pas participant à cette conversation.", "FORBIDDEN");
  }

  if (clientMessageId) {
    const existing = await ChatMessage.findOne({ senderId: user.id, clientMessageId }).lean();
    if (existing) {
      if (
        existing.conversationId.toString() !== conversationId ||
        existing.content !== trimmed ||
        existing.type !== type
      ) {
        throw new ChatError("Cet identifiant de message a déjà été utilisé.", "CONFLICT");
      }
      const existingDTO = toChatMessageDTO(existing as unknown as StoredChatMessage);
      emitMessageToParticipants(conversation, existingDTO);
      return existingDTO;
    }
  }

  let message;
  try {
    message = await ChatMessage.create({
      conversationId,
      senderId: user.id,
      senderName: user.name,
      senderRole: user.role,
      content: trimmed,
      type,
      readBy: [user.id],
      deliveredTo: [],
      clientMessageId,
    });
  } catch (error) {
    const isDuplicate = typeof error === "object" && error !== null && "code" in error && error.code === 11000;
    if (!isDuplicate || !clientMessageId) throw error;

    const existing = await ChatMessage.findOne({ senderId: user.id, clientMessageId }).lean();
    if (
      !existing ||
      existing.conversationId.toString() !== conversationId ||
      existing.content !== trimmed ||
      existing.type !== type
    ) {
      throw new ChatError("Cet identifiant de message a déjà été utilisé.", "CONFLICT");
    }
    const existingDTO = toChatMessageDTO(existing as unknown as StoredChatMessage);
    emitMessageToParticipants(conversation, existingDTO);
    return existingDTO;
  }

  const otherParticipants = conversation.participants.filter(
    (p) => p.userId.toString() !== user.id,
  );
  
  await ChatConversation.findByIdAndUpdate(conversationId, {
    lastMessageAt: new Date(),
    lastMessagePreview: trimmed.slice(0, 500),
    $inc: { "participants.$[elem].unreadCount": 1 },
  }, {
    arrayFilters: [{ "elem.userId": { $in: otherParticipants.map((p) => p.userId) } }],
  });
  
  // Create notifications for other participants
  for (const participant of otherParticipants) {
    const notification = await Notification.create({
      userId: participant.userId,
      type: "CHAT_MESSAGE",
      title: `Nouveau message de ${user.name}`,
      message: trimmed.slice(0, 200),
      data: { conversationId: conversationId.toString() },
    });
    emitToUser(participant.userId.toString(), "notification:new", {
      id: String(notification._id),
      userId: participant.userId.toString(),
      type: notification.type,
      title: notification.title,
      message: notification.message,
      data: notification.data,
      read: false,
      createdAt: notification.createdAt,
      updatedAt: notification.updatedAt,
    });
  }

  const messageDTO = toChatMessageDTO(message.toObject() as unknown as StoredChatMessage);
  emitMessageAndConversationUpdate(conversation, user.id, messageDTO, trimmed);

  return messageDTO;
}

function emitMessageAndConversationUpdate(
  conversation: { _id: unknown; participants: Array<{ userId: unknown; unreadCount?: number }> },
  senderId: string,
  message: ChatMessageDoc,
  content: string,
) {
  emitMessageToParticipants(conversation, message);
  const conversationId = String(message.conversationId);
  for (const participant of conversation.participants) {
    const participantId = String(participant.userId);
    emitToUser(participantId, "conversation:updated", {
      conversationId,
      lastMessagePreview: content.slice(0, 500),
      lastMessageAt: message.createdAt,
      unreadCount: participantId === senderId
        ? participant.unreadCount || 0
        : (participant.unreadCount || 0) + 1,
    });
  }
}

function emitMessageToParticipants(
  conversation: { participants: Array<{ userId: unknown }> },
  message: ChatMessageDoc,
) {
  for (const participant of conversation.participants) {
    emitToUser(String(participant.userId), "message:new", message);
  }
}

export async function markMessagesAsRead(
  actor: Actor,
  conversationId: string,
): Promise<void> {
  const user = requireActor(actor);
  if (!Types.ObjectId.isValid(conversationId)) {
    throw new ChatError("Conversation invalide.", "VALIDATION");
  }
  await connectDB();
  
  const conversation = await ChatConversation.findById(conversationId).lean();
  if (!conversation) {
    throw new ChatError("Conversation introuvable.", "NOT_FOUND");
  }
  
  const participant = conversation.participants.find(
    (p) => p.userId.toString() === user.id,
  );
  if (!participant) {
    throw new ChatError("Vous n'êtes pas participant à cette conversation.", "FORBIDDEN");
  }
  
  // Update messages
  const result = await ChatMessage.updateMany(
    { conversationId, senderId: { $ne: user.id }, readBy: { $ne: user.id } },
    { $addToSet: { readBy: user.id } },
  );
  
  // Update conversation unread count
  await ChatConversation.findByIdAndUpdate(conversationId, {
    $set: { "participants.$[elem].unreadCount": 0, "participants.$[elem].lastReadAt": new Date() },
  }, {
    arrayFilters: [{ "elem.userId": user.id }],
  });

  if (result.modifiedCount > 0) {
    const readAt = new Date();
    for (const otherParticipant of conversation.participants) {
      const otherUserId = otherParticipant.userId.toString();
      if (otherUserId === user.id) continue;
      emitToUser(otherUserId, "message:read", {
        conversationId,
        readBy: user.id,
        readAt,
      });
    }
  }

  emitToUser(user.id, "conversation:updated", {
    conversationId,
    unreadCount: 0,
  });
}

export async function getUnreadCount(actor: Actor): Promise<number> {
  const user = requireActor(actor);
  await connectDB();
  
  const conversations = await ChatConversation.find({
    "participants.userId": user.id,
    isActive: true,
  }).lean();
  
  let total = 0;
  for (const c of conversations) {
    const participant = c.participants.find((p) => p.userId.toString() === user.id);
    if (participant) total += participant.unreadCount || 0;
  }
  return total;
}

export async function getNotifications(
  actor: Actor,
  limit = 20,
  unreadOnly = false,
): Promise<NotificationDoc[]> {
  const user = requireActor(actor);
  await connectDB();
  
  const query: Record<string, unknown> = { userId: user.id };
  if (unreadOnly) query.read = false;
  const safeLimit = Math.min(Math.max(Number.isFinite(limit) ? limit : 20, 1), 100);

  const notifications = await Notification.find(query)
    .sort({ createdAt: -1 })
    .limit(safeLimit)
    .lean();

  return notifications.map((notification) => ({
    ...notification,
    id: String(notification._id),
    userId: String(notification.userId),
  })) as unknown as NotificationDoc[];
}

export async function markNotificationAsRead(
  actor: Actor,
  notificationId: string,
): Promise<void> {
  const user = requireActor(actor);
  await connectDB();
  
  await Notification.findOneAndUpdate(
    { _id: notificationId, userId: user.id },
    { read: true, readAt: new Date() },
  );
}

export async function markAllNotificationsAsRead(actor: Actor): Promise<void> {
  const user = requireActor(actor);
  await connectDB();
  
  await Notification.updateMany(
    { userId: user.id, read: false },
    { read: true, readAt: new Date() },
  );
}

export async function deleteNotification(
  actor: Actor,
  notificationId: string,
): Promise<void> {
  const user = requireActor(actor);
  await connectDB();
  await Notification.deleteOne({ _id: notificationId, userId: user.id });
}

export async function createSystemNotification(
  userId: string,
  type: "CHAT_MESSAGE" | "APPOINTMENT_REQUEST" | "APPOINTMENT_ACCEPTED" | "APPOINTMENT_REFUSED" | "APPOINTMENT_CANCELLED" | "APPOINTMENT_REMINDER" | "VERIFICATION_UPDATE" | "SYSTEM",
  title: string,
  message: string,
  data?: Record<string, unknown>,
): Promise<void> {
  await connectDB();
  await Notification.create({ userId, type, title, message, data });
}

export async function getAdminChatTargets(): Promise<Array<{ id: string; name: string; role: string }>> {
  await connectDB();
  
  const users = await User.find({}, { name: 1, role: 1 }).lean();
  return users.map((u) => ({ id: u._id.toString(), name: u.name, role: u.role }));
}