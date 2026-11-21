export class PresenceRegistry {
  private readonly socketsByUser = new Map<string, Set<string>>();

  connect(userId: string, socketId: string): boolean {
    let sockets = this.socketsByUser.get(userId);
    if (!sockets) {
      sockets = new Set();
      this.socketsByUser.set(userId, sockets);
    }

    const wasOffline = sockets.size === 0;
    sockets.add(socketId);
    return wasOffline;
  }

  disconnect(userId: string, socketId: string): boolean {
    const sockets = this.socketsByUser.get(userId);
    if (!sockets || !sockets.delete(socketId)) return false;
    if (sockets.size > 0) return false;

    this.socketsByUser.delete(userId);
    return true;
  }

  isOnline(userId: string): boolean {
    return (this.socketsByUser.get(userId)?.size ?? 0) > 0;
  }
}
