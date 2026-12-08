import type { Server, Socket } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@recall/shared';
import type { Room } from '../rooms/Room.js';
import type { RoomStore } from '../rooms/RoomStore.js';
import type { ConnectionGate } from '../security/ConnectionGate.js';
import type { UploadQuota } from '../security/UploadQuota.js';
import type { Storage } from '../storage/index.js';

export interface SocketData {
  roomId?: string;
  /** When this socket was last outside any room. */
  idleSince?: number;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
type InterServerEvents = {};

export type IoServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export type IoSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

export interface HandlerContext {
  io: IoServer;
  socket: IoSocket;
  /** Address used for rate limits. */
  ip: string;
  rooms: RoomStore;
  storage: Storage;
  gate: ConnectionGate;
  uploads: UploadQuota;
  /** The room this socket has joined, if any. */
  currentRoom(): Room | undefined;
}

/** Disconnects a client and tells it why. Socket.io clients don't reconnect by themselves after this. */
export function endConnection(socket: IoSocket, message: string): void {
  socket.emit('removed', message);
  socket.disconnect();
}
