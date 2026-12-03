import type { Server, Socket } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@recall/shared';
import type { Room } from '../rooms/Room.js';
import type { RoomStore } from '../rooms/RoomStore.js';
import type { Storage } from '../storage/index.js';

export interface SocketData {
  roomId?: string;
  username?: string;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
type InterServerEvents = {};

export type IoServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export type IoSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

export interface HandlerContext {
  io: IoServer;
  socket: IoSocket;
  rooms: RoomStore;
  storage: Storage;
  /** The room this socket has joined, if any. */
  currentRoom(): Room | undefined;
}
