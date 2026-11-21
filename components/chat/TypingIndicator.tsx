"use client";

interface TypingIndicatorProps {
  users: Array<{ userId: string; userName: string }>;
}

export function TypingIndicator({ users }: TypingIndicatorProps) {
  if (users.length === 0) return null;

  const text = users.length === 1
    ? `${users[0].userName} est en train d'écrire...`
    : users.length === 2
    ? `${users[0].userName} et ${users[1].userName} sont en train d'écrire...`
    : `Plusieurs personnes sont en train d'écrire...`;

  return (
    <div className="flex items-center justify-start px-4 py-2">
      <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 px-3 py-1.5 rounded-xl">
        <div className="flex gap-1">
          <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
          <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
          <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
        </div>
        <span>{text}</span>
      </div>
    </div>
  );
}