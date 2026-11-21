import type { Server } from "socket.io";

type RealtimeGlobal = typeof globalThis & {
  __rdvSocketIo?: Server;
};

export function setRealtimeServer(server: Server) {
  (globalThis as RealtimeGlobal).__rdvSocketIo = server;
}

export function emitToUser(userId: string, event: string, payload: unknown) {
  const server = (globalThis as RealtimeGlobal).__rdvSocketIo;
  if (!server) return;

  const room = `user:${userId}`;
  server.to(room).emit(event, payload);
}

export function emitToConversation(conversationId: string, event: string, payload: unknown) {
  const server = (globalThis as RealtimeGlobal).__rdvSocketIo;
  if (!server) return;
  server.to(`conversation:${conversationId}`).emit(event, payload);
}

export function emitBroadcast(event: string, payload: unknown) {
  const server = (globalThis as RealtimeGlobal).__rdvSocketIo;
  if (!server) return;
  server.emit(event, payload);
}
