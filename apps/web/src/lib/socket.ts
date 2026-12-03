import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@recall/shared';
import { SERVER_URL } from '../config';

export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** One socket for the whole app; connected when a board opens. */
export const socket: AppSocket = SERVER_URL
  ? io(SERVER_URL, { autoConnect: false })
  : io({ autoConnect: false });
