import type { HandlerContext } from '../types.js';
import { joinSchema, parse } from '../validate.js';

/** Joining, leaving and disconnecting. */
export function registerRoomHandlers(ctx: HandlerContext): void {
  const { io, socket, rooms } = ctx;

  const leaveCurrentRoom = () => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    socket.data.roomId = undefined;
    void socket.leave(roomId);

    const room = rooms.get(roomId);
    if (!room) return;
    const result = room.leave(socket.id);
    if (result.empty) {
      rooms.delete(roomId);
      return;
    }
    if (result.newHost) {
      io.to(roomId).emit('host_changed', { hostId: result.newHost.id, hostName: result.newHost.username });
      io.to(roomId).emit('permissions_updated', room.allowedDrawers);
    }
    io.to(roomId).emit('room_users', room.users);
  };

  socket.on('join_room', (raw) => {
    const data = parse(joinSchema, raw);
    if (!data) {
      socket.emit('room_error', 'Enter a name and a room ID.');
      return;
    }
    if (socket.data.roomId) leaveCurrentRoom();

    const existing = rooms.get(data.roomId);
    if (existing?.isFull) {
      socket.emit('room_error', 'This room is full.');
      return;
    }

    const room = rooms.getOrCreate(data.roomId);
    room.join({ id: socket.id, username: data.username });
    socket.data.roomId = room.id;
    socket.data.username = data.username;
    void socket.join(room.id);

    socket.emit('room_state', room.snapshot());
    io.to(room.id).emit('room_users', room.users);
    io.to(room.id).emit('permissions_updated', room.allowedDrawers);
  });

  socket.on('leave_room', leaveCurrentRoom);
  socket.on('disconnect', leaveCurrentRoom);
}
