import { createWriteStream } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import express, { Router, type Request, type Response } from 'express';
import type { UploadContentType, UploadTarget } from '@recall/shared';
import { newFileKey, type Storage } from './Storage.js';

interface PendingUpload {
  contentType: UploadContentType;
  size: number;
  expiresAt: number;
}

const UPLOAD_TTL_MS = 5 * 60 * 1000;

/**
 * Development / docker-compose storage: the browser PUTs the file to this
 * server, which writes it to disk and serves it at /files. It mirrors the S3
 * presigned-PUT flow so the client code is identical in both environments.
 */
export class LocalStorage implements Storage {
  private pending = new Map<string, PendingUpload>();

  constructor(private readonly dir: string) {}

  async createUpload(contentType: UploadContentType, size: number): Promise<UploadTarget> {
    this.prune();
    const key = newFileKey(contentType);
    this.pending.set(key, { contentType, size, expiresAt: Date.now() + UPLOAD_TTL_MS });
    return {
      uploadUrl: `/api/local-upload/${key}`,
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      fileUrl: `/${key}`,
    };
  }

  /** Handles PUT /api/local-upload/files/<name> and serves GET /files/<name>. */
  router(): Router {
    const router = Router();
    router.put('/api/local-upload/files/:name', (req, res) => {
      void this.handlePut(req, res);
    });
    router.use(
      '/files',
      express.static(this.dir, {
        immutable: true,
        maxAge: '7d',
        setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
      }),
    );
    return router;
  }

  private async handlePut(req: Request, res: Response): Promise<void> {
    const key = `files/${String(req.params.name)}`;
    const slot = this.pending.get(key);
    if (!slot || slot.expiresAt < Date.now()) {
      res.status(403).json({ error: 'Unknown or expired upload' });
      return;
    }
    if (req.headers['content-type'] !== slot.contentType) {
      res.status(400).json({ error: 'Content-Type does not match the upload request' });
      return;
    }
    this.pending.delete(key);

    const dest = path.join(this.dir, path.basename(key));
    await mkdir(this.dir, { recursive: true });

    let received = 0;
    const limit = new Transform({
      transform(chunk: Buffer, _enc, cb) {
        received += chunk.length;
        if (received > slot.size) cb(new Error('Upload larger than declared'));
        else cb(null, chunk);
      },
    });

    try {
      await pipeline(req, limit, createWriteStream(dest));
      res.status(200).end();
    } catch {
      await rm(dest, { force: true });
      if (!res.headersSent) res.status(400).json({ error: 'Upload failed' });
    }
  }

  private prune(): void {
    const now = Date.now();
    for (const [key, slot] of this.pending) {
      if (slot.expiresAt < now) this.pending.delete(key);
    }
  }
}
