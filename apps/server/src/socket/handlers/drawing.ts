import type { HandlerContext } from '../types.js';
import { extendStrokeSchema, parse, shapeSchema } from '../validate.js';

/** Shapes, strokes, clear, undo and redo. */
export function registerDrawingHandlers(ctx: HandlerContext): void {
  const { io, socket, currentRoom } = ctx;

  socket.on('draw_shape', (raw) => {
    const room = currentRoom();
    const shape = parse(shapeSchema, raw);
    if (room && shape && room.addShape(socket.id, shape)) {
      socket.to(room.id).emit('new_shape', shape);
    }
  });

  socket.on('update_shape', (raw) => {
    const room = currentRoom();
    const shape = parse(shapeSchema, raw);
    if (room && shape && room.updateShape(socket.id, shape)) {
      socket.to(room.id).emit('shape_updated', shape);
    }
  });

  socket.on('extend_stroke', (raw) => {
    const room = currentRoom();
    const data = parse(extendStrokeSchema, raw);
    if (room && data && room.extendStroke(socket.id, data.id, data.points)) {
      socket.to(room.id).emit('stroke_extended', data);
    }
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
