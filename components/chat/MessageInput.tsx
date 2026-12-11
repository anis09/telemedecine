"use client";

import { useState, useRef, useEffect } from "react";

interface MessageInputProps {
  onSend: (content: string, type: "TEXT" | "FILE", clientMessageId: string) => Promise<void>;
  disabled?: boolean;
  onTyping?: () => void;
}

export function MessageInput({ onSend, disabled, onTyping }: MessageInputProps) {
  const [content, setContent] = useState("");
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [sendError, setSendError] = useState("");
  const [sending, setSending] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const emojiPickerRef = useRef<HTMLDivElement>(null);
  const sendingRef = useRef(false);
  const pendingMessageRef = useRef<{ content: string; id: string } | null>(null);

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 120)}px`;
    }
  }, [content]);

  const handleRetry = async () => {
    const pending = pendingMessageRef.current;
    if (!pending) return;
    setSendError("");
    sendingRef.current = true;
    setSending(true);
    try {
      await onSend(pending.content, "TEXT", pending.id);
      pendingMessageRef.current = null;
      setContent("");
      if (textareaRef.current) textareaRef.current.style.height = "auto";
    } catch (error) {
      setSendError(error instanceof Error ? error.message : "Impossible d'envoyer le message.");
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() || disabled || sendingRef.current) return;
    const message = content.trim();
    const retryMessage = pendingMessageRef.current;
    const clientMessageId = retryMessage?.content === message
      ? retryMessage.id
      : crypto.randomUUID();
    pendingMessageRef.current = { content: message, id: clientMessageId };
    sendingRef.current = true;
    setSending(true);
    setSendError("");
    try {
      await onSend(message, "TEXT", clientMessageId);
      pendingMessageRef.current = null;
      setContent("");
      if (textareaRef.current) textareaRef.current.style.height = "auto";
    } catch (error) {
      setSendError(error instanceof Error ? error.message : "Impossible d'envoyer le message.");
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const handleTyping = () => {
    onTyping?.();
  };

  // Simple emoji list
  const emojis = ["😀", "😂", "😍", "😊", "😭", "😡", "👍", "👎", "❤️", "🔥", "🎉", "😎", "🤔", "😴", "🤯", "🤗", "🙏", "💪", "🌟", "✨"];

  const insertEmoji = (emoji: string) => {
    setContent((prev) => prev + emoji);
    if (textareaRef.current) {
      textareaRef.current.focus();
    }
  };

  // Click outside to close emoji picker
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (emojiPickerRef.current && !emojiPickerRef.current.contains(event.target as Node)) {
        setShowEmojiPicker(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="chat-composer">
      <form onSubmit={handleSubmit} className="chat-composer-form">
        <div className="flex items-end gap-2">
          {/* Emoji */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowEmojiPicker(!showEmojiPicker)}
              className="p-2 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-xl transition-colors flex-shrink-0"
              title="Émojis"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.828 14.828a4 4 0 01-5.656 0M9 10h1m4 0h1m-6 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </button>

            {showEmojiPicker && (
              <div
                ref={emojiPickerRef}
                className="absolute bottom-full left-0 mb-2 p-3 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-lg z-50"
              >
                <div className="grid grid-cols-7 gap-1">
                  {emojis.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => insertEmoji(emoji)}
                      className="p-2 text-2xl hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Textarea */}
          <div className="flex-1 relative">
            <textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => {
                setContent(e.target.value);
                handleTyping();
              }}
              onKeyDown={handleKeyDown}
              placeholder="Écrire un message..."
              disabled={disabled}
              rows={1}
              className="chat-textarea"
              style={{ lineHeight: "1.5" }}
            />
          </div>

          {/* Send Button */}
          <button
            type="submit"
            disabled={disabled || sending || !content.trim()}
            className="chat-send-button"
            title="Envoyer"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
            </svg>
          </button>
        </div>
        {(sendError || sending) && (
          <div className="mt-2 px-1 text-xs" role={sendError ? "alert" : "status"}>
            {sendError ? (
              <>
                <span className="text-red-600 dark:text-red-400">{sendError}</span>
                <button
                  type="button"
                  onClick={handleRetry}
                  disabled={sending}
                  className="ml-2 text-xs underline text-blue-600 dark:text-blue-400 hover:text-blue-500 dark:hover:text-blue-400"
                >
                  Réessayer
                </button>
              </>
            ) : (
              <span className="text-gray-500 dark:text-gray-400">Envoi en cours…</span>
            )}
          </div>
        )}
      </form>
    </div>
  );
}
