import type { JoinResult, Room } from '../../rooms/Room.js';
import { endConnection, type HandlerContext, type IoServer } from '../types.js';
import { joinSchema, parse } from '../validate.js';

const JOIN_ERRORS: Record<Extract<JoinResult, { ok: false }>['reason'], string> = {
  full: 'This room is full.',
  locked: 'This room is locked. Ask the host to unlock it.',
  removed: 'The host removed you from this room.',
};

/** Tells everyone who the host is now (or that the host is away). */
export function announceHost(io: IoServer, room: Room): void {
  io.to(room.id).emit('host_changed', { hostId: room.hostId, hostName: room.hostName });
  io.to(room.id).emit('permissions_updated', room.allowedDrawers);
}

/** Joining, leaving and disconnecting. */
export function registerRoomHandlers(ctx: HandlerContext): void {
  const { io, socket, ip, rooms, gate } = ctx;

  /** Detaches this socket from its room, if it is in one. */
  const detach = (): Room | undefined => {
    const room = ctx.currentRoom();
    if (socket.data.roomId) void socket.leave(socket.data.roomId);
    socket.data.roomId = undefined;
    socket.data.idleSince = Date.now();
    return room;
  };

  const leave = () => {
    const room = detach();
    if (!room) return;
    const result = room.leave(socket.id);
    if (result.empty) {
      rooms.delete(room.id);
      return;
    }
    if (result.newHost) announceHost(io, room);
    io.to(room.id).emit('room_users', room.users);
  };

  socket.on('join_room', (raw) => {
    const data = parse(joinSchema, raw);
    if (!data) {
      socket.emit('room_error', 'Enter a name and a room ID. If you already did, refresh the page.');
      return;
    }
    leave();

    let room = rooms.get(data.roomId);
    if (!room) {
      if (rooms.isFull) {
        socket.emit('room_error', 'Recall is at capacity right now. Try again in a few minutes.');
        return;
      }
      if (!gate.allowNewRoom(ip)) {
        socket.emit('room_error', 'Too many new rooms from your network. Try again later.');
        return;
      }
      room = rooms.create(data.roomId);
    }

    const result = room.join({ id: socket.id, username: data.username }, data.sessionKey);
    if (!result.ok) {
      socket.emit('room_error', JOIN_ERRORS[result.reason]);
      return;
    }
    const replaced = result.replacedId ? io.sockets.sockets.get(result.replacedId) : undefined;
    if (replaced) {
      replaced.data.roomId = undefined;
      void replaced.leave(room.id);
      endConnection(replaced, 'You joined this room from another tab.');
    }
    socket.data.roomId = room.id;
    void socket.join(room.id);

    socket.emit('room_state', room.snapshot());
    io.to(room.id).emit('room_users', room.users);
    announceHost(io, room);
  });

  socket.on('leave_room', leave);

  socket.on('disconnect', () => {
    const room = detach();
    if (!room) return;
    if (room.disconnect(socket.id).hostAway) announceHost(io, room);
    io.to(room.id).emit('room_users', room.users);
  });
}
