import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import type { Config } from '../config.js';
import type { RoomStore } from '../rooms/RoomStore.js';
import type { Storage } from '../storage/index.js';
import { registerDrawingHandlers } from './handlers/drawing.js';
import { registerHostHandlers } from './handlers/host.js';
import { registerPageHandlers } from './handlers/pages.js';
import { registerRoomHandlers } from './handlers/room.js';
import type { HandlerContext, IoServer } from './types.js';

export function createSocketServer(
  httpServer: HttpServer,
  deps: { config: Config; rooms: RoomStore; storage: Storage },
): IoServer {
  const io: IoServer = new Server(httpServer, {
    cors: deps.config.corsOrigins.length > 0 ? { origin: deps.config.corsOrigins } : undefined,
    // Strokes are sent incrementally, so messages stay small; 1 MB is plenty.
    maxHttpBufferSize: 1_000_000,
  });

  io.on('connection', (socket) => {
    const ctx: HandlerContext = {
      io,
      socket,
      rooms: deps.rooms,
      storage: deps.storage,
      currentRoom: () => (socket.data.roomId ? deps.rooms.get(socket.data.roomId) : undefined),
    };
    registerRoomHandlers(ctx);
    registerDrawingHandlers(ctx);
    registerHostHandlers(ctx);
    registerPageHandlers(ctx);
  });

  return io;
}
