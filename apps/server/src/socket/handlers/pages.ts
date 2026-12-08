import { isUploadContentType } from '@recall/shared';
import type { HandlerContext } from '../types.js';
import { idSchema, importDocumentSchema, parse, uploadRequestSchema } from '../validate.js';

/** Uploading material and managing the room's pages. */
export function registerPageHandlers(ctx: HandlerContext): void {
  const { io, socket, ip, storage, uploads, currentRoom } = ctx;

  socket.on('request_upload', async (raw, ack) => {
    if (typeof ack !== 'function') return;
    const room = currentRoom();
    if (!room || !room.canDraw(socket.id)) {
      ack({ ok: false, error: 'You need drawing permission to import files.' });
      return;
    }
    const req = parse(uploadRequestSchema, raw);
    if (!req) {
      ack({ ok: false, error: 'That file is too large (20 MB max).' });
      return;
    }
    if (!isUploadContentType(req.contentType)) {
      ack({ ok: false, error: 'Only PDF, PNG, JPEG and WebP files can be imported.' });
      return;
    }
    const refused = uploads.reserve(room, ip, req.size);
    if (refused) {
      ack({ ok: false, error: refused });
      return;
    }
    try {
      const target = await storage.createUpload(req.contentType, req.size);
      room.addUpload(target.fileUrl);
      ack({ ok: true, data: target });
    } catch (err) {
      console.error('createUpload failed', err);
      ack({ ok: false, error: 'Could not start the upload. Try again.' });
    }
  });

  socket.on('import_document', (raw, ack) => {
    if (typeof ack !== 'function') return;
    const room = currentRoom();
    const doc = parse(importDocumentSchema, raw);
    if (!room || !doc || (doc.kind === 'image' && doc.pages.length !== 1)) {
      ack({ ok: false, error: 'Invalid import.' });
      return;
    }
    if (!room.importDocument(socket.id, doc)) {
      ack({ ok: false, error: 'Could not add these pages (permission or page limit).' });
      return;
    }
    io.to(room.id).emit('pages_updated', room.pages);
    ack({ ok: true, data: undefined });
  });

  socket.on('add_blank_page', () => {
    const room = currentRoom();
    if (room && room.addBlankPage(socket.id)) {
      io.to(room.id).emit('pages_updated', room.pages);
    }
  });

  socket.on('remove_page', (raw) => {
    const room = currentRoom();
    const pageId = parse(idSchema, raw);
    if (room && pageId && room.removePage(socket.id, pageId)) {
      io.to(room.id).emit('pages_updated', room.pages);
      io.to(room.id).emit('shapes_replaced', room.shapes);
    }
  });
}
