import type { DrawResult, Room } from '../../rooms/Room.js';
import type { HandlerContext } from '../types.js';
import { extendStrokeSchema, parse, resizeSchema, shapeSchema } from '../validate.js';

const REJECTED: Partial<Record<DrawResult, string>> = {
  full: 'This board is full. Clear it or remove a page to keep drawing.',
  too_long: 'That stroke got too long. Lift the pen and start a new one.',
};

/** Shapes, strokes, clear, undo and redo. */
export function registerDrawingHandlers(ctx: HandlerContext): void {
  const { io, socket, currentRoom } = ctx;

  /** Tells the drawer when a limit stopped them, so their screen matches everyone else's. */
  const reject = (room: Room, id: string, result: DrawResult) => {
    const message = REJECTED[result];
    if (message) socket.emit('draw_rejected', { id, shape: room.shapes.find((s) => s.id === id) ?? null, message });
  };

  socket.on('draw_shape', (raw) => {
    const room = currentRoom();
    const shape = parse(shapeSchema, raw);
    if (!room || !shape) return;
    const result = room.addShape(socket.id, shape);
    if (result === 'ok') socket.to(room.id).emit('new_shape', shape);
    else reject(room, shape.id, result);
  });

  socket.on('update_shape', (raw) => {
    const room = currentRoom();
    const shape = parse(resizeSchema, raw);
    if (room && shape && room.updateShape(socket.id, shape)) {
      socket.to(room.id).emit('shape_updated', shape);
    }
  });

  socket.on('extend_stroke', (raw) => {
    const room = currentRoom();
    const data = parse(extendStrokeSchema, raw);
    if (!room || !data) return;
    const result = room.extendStroke(socket.id, data.id, data.points);
    if (result === 'ok') socket.to(room.id).emit('stroke_extended', data);
    else reject(room, data.id, result);
  });

  const replaceAll = (action: 'clear' | 'undo' | 'redo') => () => {
    const room = currentRoom();
    if (room && room[action](socket.id)) {
      io.to(room.id).emit('shapes_replaced', room.shapes);
    }
  };

  socket.on('clear_canvas', replaceAll('clear'));
  socket.on('undo', replaceAll('undo'));
  socket.on('redo', replaceAll('redo'));
}
