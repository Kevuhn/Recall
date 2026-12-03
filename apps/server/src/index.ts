import http from 'node:http';
import { createApp } from './app.js';
import { config } from './config.js';
import { RoomStore } from './rooms/RoomStore.js';
import { createSocketServer } from './socket/index.js';
import { createStorage } from './storage/index.js';

const rooms = new RoomStore();
const storage = createStorage(config);
const app = createApp({ config, rooms, storage });
const server = http.createServer(app);
const io = createSocketServer(server, { config, rooms, storage });

server.listen(config.port, () => {
  console.log(`Recall server listening on port ${config.port} (storage: ${config.storage})`);
});

const shutdown = () => {
  console.log('Shutting down');
  void io.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5_000).unref();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
