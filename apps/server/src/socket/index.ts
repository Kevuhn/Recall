import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import type { Config } from '../config.js';
import type { RoomStore } from '../rooms/RoomStore.js';
import { clientIp } from '../security/clientIp.js';
import { ConnectionGate } from '../security/ConnectionGate.js';
import { EventGuard } from '../security/eventGuard.js';
import { IDLE_SOCKET_MS, SWEEP_INTERVAL_MS } from '../security/limits.js';
import { UploadQuota } from '../security/UploadQuota.js';
import type { Storage } from '../storage/index.js';
import { registerDrawingHandlers } from './handlers/drawing.js';
import { registerHostHandlers } from './handlers/host.js';
import { registerPageHandlers } from './handlers/pages.js';
import { announceHost, registerRoomHandlers } from './handlers/room.js';
import { endConnection, type HandlerContext, type IoServer } from './types.js';

export function createSocketServer(
  httpServer: HttpServer,
  deps: { config: Config; rooms: RoomStore; storage: Storage },
): IoServer {
  const { rooms, storage } = deps;
  const gate = new ConnectionGate();
  const uploads = new UploadQuota();

  const io: IoServer = new Server(httpServer, {
    cors: deps.config.corsOrigins.length > 0 ? { origin: deps.config.corsOrigins } : undefined,
    // Strokes are sent incrementally, so messages stay small.
    maxHttpBufferSize: 100_000,
    // Runs once per new connection, before any socket.io work is done.
    allowRequest: (req, callback) => {
      const allowed = gate.allowConnection(clientIp(req));
      callback(allowed ? null : 'Too many connections', allowed);
    },
  });

  io.engine.on('connection', (raw: { request: Parameters<typeof clientIp>[0]; once(e: 'close', f: () => void): void }) => {
    const ip = clientIp(raw.request);
    gate.opened(ip);
    raw.once('close', () => gate.closed(ip));
  });

  io.on('connection', (socket) => {
    socket.data.idleSince = Date.now();
    const ctx: HandlerContext = {
      io,
      socket,
      ip: clientIp(socket.request),
      rooms,
      storage,
      gate,
      uploads,
      currentRoom: () => (socket.data.roomId ? rooms.get(socket.data.roomId) : undefined),
    };

    const guard = new EventGuard();
    socket.use((packet, next) => {
      const args: unknown[] = packet;
      const verdict = guard.check(String(args[0]), args[1], ctx.currentRoom()?.size ?? 0);
      if (verdict === 'allow') {
        next();
      } else if (verdict === 'disconnect') {
        endConnection(socket, 'You were disconnected for sending too much too quickly.');
      } else {
        const ack = args.at(-1);
        if (typeof ack === 'function') ack({ ok: false, error: 'Too many requests. Wait a moment and try again.' });
      }
    });

    registerRoomHandlers(ctx);
    registerDrawingHandlers(ctx);
    registerHostHandlers(ctx);
    registerPageHandlers(ctx);
  });

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const { room } of rooms.sweep(now)) announceHost(io, room);
    for (const socket of io.sockets.sockets.values()) {
      const { roomId, idleSince } = socket.data;
      if (!roomId && now - (idleSince ?? now) >= IDLE_SOCKET_MS) socket.disconnect();
    }
    gate.sweep();
    uploads.sweep();
  }, SWEEP_INTERVAL_MS);
  sweep.unref();
  httpServer.once('close', () => clearInterval(sweep));

  return io;
}
