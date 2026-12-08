import type { Rate } from './rateLimit.js';

/**
 * Abuse limits. A whole school often shares one IP address, so per-IP limits
 * are loose and the tight ones apply to a single connection.
 */

const MB = 1024 * 1024;
const GB = 1024 * MB;
const HOUR = 60 * 60;
const DAY = 24 * HOUR;

/** Per connection. */
export const SOCKET_RATES = {
  /** Strokes and view changes are sent once per animation frame; this covers 240 Hz screens. */
  draw: { burst: 600, perSecond: 300 },
  /** Coordinates, across all strokes. */
  points: { burst: 40_000, perSecond: 10_000 },
  /** Undo, redo, clear and page changes, which can resend the whole board to everyone. */
  board: { burst: 15, perSecond: 5 },
  /** Joining, permissions, uploads and everything else. */
  control: { burst: 20, perSecond: 2 },
  /** Dropped events tolerated before disconnecting. Holding down Ctrl+Z drops about 25 per second, which is fine. */
  strikes: { burst: 300, perSecond: 30 },
} satisfies Record<string, Rate>;

/** Per IP address. */
export const IP_LIMITS = {
  connections: 300,
  newConnections: { burst: 300, perSecond: 300 / 60 },
  newRooms: { burst: 60, perSecond: 60 / HOUR },
  uploadBytes: { burst: 1 * GB, perSecond: (1 * GB) / DAY },
} satisfies Record<string, Rate | number>;

/** Whole server, sized for a container with 700 MB of memory. */
export const SERVER_LIMITS = {
  connections: 1_000,
  rooms: 300,
  /** Coordinates on all boards together, about 100 MB. */
  points: 12_000_000,
  uploadBytes: { burst: 2 * GB, perSecond: (2 * GB) / DAY },
};

export const ROOM_UPLOADS = { files: 30, bytes: 300 * MB };

/** How long a disconnected host's role is held before someone else takes over. */
export const HOST_GRACE_MS = 60_000;
/** How long a room with nobody connected is kept. */
export const EMPTY_ROOM_HOLD_MS = 120_000;
/** Connections that aren't in a room are closed after this long. */
export const IDLE_SOCKET_MS = 30_000;
export const SWEEP_INTERVAL_MS = 5_000;
