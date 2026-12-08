import type { User } from '@recall/shared';
import { EMPTY_ROOM_HOLD_MS, HOST_GRACE_MS, SERVER_LIMITS } from '../security/limits.js';
import { Room, type PointBudget } from './Room.js';

/** In-memory room registry. Rooms disappear shortly after their last user disconnects. */
export class RoomStore {
  private rooms = new Map<string, Room>();
  private budget: PointBudget = { used: 0, limit: SERVER_LIMITS.points };

  get(roomId: string): Room | undefined {
    return this.rooms.get(roomId);
  }

  create(roomId: string): Room {
    const room = new Room(roomId, this.budget);
    this.rooms.set(roomId, room);
    return room;
  }

  delete(roomId: string): void {
    this.rooms.get(roomId)?.dispose();
    this.rooms.delete(roomId);
  }

  /** Discards abandoned rooms and replaces hosts who didn't come back in time. Returns the hosts it changed. */
  sweep(now = Date.now()): { room: Room; newHost: User }[] {
    const changed: { room: Room; newHost: User }[] = [];
    for (const room of this.rooms.values()) {
      if (room.emptySince !== null) {
        if (now - room.emptySince >= EMPTY_ROOM_HOLD_MS) this.delete(room.id);
      } else if (room.hostAwaySince !== null && now - room.hostAwaySince >= HOST_GRACE_MS) {
        const newHost = room.expireHost();
        if (newHost) changed.push({ room, newHost });
      }
    }
    return changed;
  }

  get size(): number {
    return this.rooms.size;
  }

  get isFull(): boolean {
    return this.rooms.size >= SERVER_LIMITS.rooms;
  }
}
