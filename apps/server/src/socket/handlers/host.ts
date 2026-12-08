import { endConnection, type HandlerContext } from '../types.js';
import { idSchema, lockedSchema, parse, viewSchema } from '../validate.js';

/** Host-only controls: the shared view, drawing permissions, removing people and locking the room. */
export function registerHostHandlers(ctx: HandlerContext): void {
  const { io, socket, currentRoom } = ctx;

  socket.on('update_view', (raw) => {
    const room = currentRoom();
    const view = parse(viewSchema, raw);
    if (room && view && room.setView(socket.id, view)) {
      socket.to(room.id).emit('view_updated', view);
    }
  });

  socket.on('toggle_draw_permission', (raw) => {
    const room = currentRoom();
    const userId = parse(idSchema, raw);
    if (room && userId && room.togglePermission(socket.id, userId)) {
      io.to(room.id).emit('permissions_updated', room.allowedDrawers);
    }
  });

  socket.on('remove_user', (raw) => {
    const room = currentRoom();
    const userId = parse(idSchema, raw);
    if (!room || !userId || !room.removeUser(socket.id, userId)) return;
    const target = io.sockets.sockets.get(userId);
    if (target) {
      target.data.roomId = undefined;
      void target.leave(room.id);
      endConnection(target, 'The host removed you from this room.');
    }
    io.to(room.id).emit('room_users', room.users);
    io.to(room.id).emit('permissions_updated', room.allowedDrawers);
  });

  socket.on('set_locked', (raw) => {
    const room = currentRoom();
    const locked = parse(lockedSchema, raw);
    if (room && locked !== undefined && room.setLocked(socket.id, locked)) {
      io.to(room.id).emit('lock_changed', locked);
    }
  });
}
