"use client";

interface MessageBubbleProps {
  message: {
    id: string;
    content: string;
    type: "TEXT" | "SYSTEM" | "FILE";
    createdAt: string;
    readBy: string[];
    deliveredTo: string[];
  };
  isOwn: boolean;
  showAvatar: boolean;
  showTail: boolean;
  senderName: string;
  readBy: string[];
  deliveredTo: string[];
  recipientUserId: string;
  deliveryState?: "SENDING" | "SENT";
}

function formatTime(dateString: string): string {
  try {
    return new Date(dateString).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function getDeliveryStatus(
  readBy: string[],
  deliveredTo: string[],
  recipientUserId: string,
  deliveryState?: "SENDING" | "SENT",
): "SENDING" | "SENT" | "DELIVERED" | "READ" {
  if (deliveryState === "SENDING") return "SENDING";
  if (readBy.includes(recipientUserId)) return "READ";
  if (deliveredTo.includes(recipientUserId)) return "DELIVERED";
  return "SENT";
}

export function MessageBubble({
  message,
  isOwn,
  showAvatar,
  showTail,
  senderName,
  readBy,
  deliveredTo,
  recipientUserId,
  deliveryState,
}: MessageBubbleProps) {
  const deliveryStatus = getDeliveryStatus(readBy, deliveredTo, recipientUserId, deliveryState);
  const time = formatTime(message.createdAt);

  if (message.type === "SYSTEM") {
    return (
      <div className="chat-system-message">
        <span>
          {message.content}
        </span>
      </div>
    );
  }

  return (
    <div className={`chat-message-row ${isOwn ? "is-own" : "is-other"}`}>
      <div className={`chat-message-group ${isOwn ? "is-own" : ""}`}>
        {!isOwn && showAvatar && (
          <div className="chat-message-avatar">
            {senderName?.[0]?.toUpperCase() || "U"}
          </div>
        )}
        {isOwn && showAvatar && <div className="flex-shrink-0 w-8" />}
        
        <div className={`flex flex-col ${isOwn ? "items-end" : "items-start"}`}>
          {!isOwn && showTail && (
            <p className="chat-message-sender">
              {senderName}
            </p>
          )}
          <div
            className={`chat-message-bubble ${isOwn ? "is-own" : "is-other"}`}
          >
            <p className="chat-message-content">{message.content}</p>
            
            <div className={`flex items-center gap-1.5 mt-1.5 ${isOwn ? "justify-end" : "justify-start"}`}>
              <span className="chat-message-time">
                {time}
              </span>
              {isOwn && (
                <span
                  className={`flex items-center ${deliveryStatus === "READ" ? "text-teal-100" : "text-white/70"}`}
                  title={{
                    SENDING: "Envoi en cours",
                    SENT: "Envoyé",
                    DELIVERED: "Reçu",
                    READ: "Lu",
                  }[deliveryStatus]}
                  aria-label={{
                    SENDING: "Envoi en cours",
                    SENT: "Envoyé",
                    DELIVERED: "Reçu",
                    READ: "Lu",
                  }[deliveryStatus]}
                >
                  {deliveryStatus === "SENDING" ? (
                    <span className="text-[10px]">…</span>
                  ) : deliveryStatus === "SENT" ? (
                    <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/>
                    </svg>
                  ) : (
                    <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M18 7l-1.41-1.41-6.34 6.34 1.41 1.41L18 7zm4.24-1.41L11.66 16.17 7.48 12l-1.41 1.41L11.66 19l12-12-1.42-1.41zM.41 13.41L6 19l1.41-1.41L1.83 12 .41 13.41z"/>
                    </svg>
                  )}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}