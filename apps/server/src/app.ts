import cors from 'cors';
import express, { type Express } from 'express';
import type { Config } from './config.js';
import type { RoomStore } from './rooms/RoomStore.js';
import { LocalStorage, type Storage } from './storage/index.js';

export function createApp(deps: { config: Config; rooms: RoomStore; storage: Storage }): Express {
  const app = express();
  app.disable('x-powered-by');
  // One proxy (CloudFront or nginx); anything earlier in X-Forwarded-For can be faked.
  app.set('trust proxy', 1);

  if (deps.config.corsOrigins.length > 0) {
    app.use(cors({ origin: deps.config.corsOrigins }));
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: deps.rooms.size, uptime: Math.round(process.uptime()) });
  });

  // In local mode this server also accepts uploads and serves /files.
  if (deps.storage instanceof LocalStorage) {
    app.use(deps.storage.router());
  }

  return app;
}
