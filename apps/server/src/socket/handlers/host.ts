import type { HandlerContext } from '../types.js';
import { idSchema, parse, viewSchema } from '../validate.js';

/** Host-only controls: the shared view and drawing permissions. */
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
}
