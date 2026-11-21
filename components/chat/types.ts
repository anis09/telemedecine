export interface ChatConversation {
  id: string;
  participants: Array<{
    userId: string;
    role: "PATIENT" | "DOCTOR" | "ADMIN";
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

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderRole: "PATIENT" | "DOCTOR" | "ADMIN";
  content: string;
  type: "TEXT" | "SYSTEM" | "FILE";
  readBy: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Notification {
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