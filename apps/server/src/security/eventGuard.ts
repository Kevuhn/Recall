import { SOCKET_RATES } from './limits.js';
import { TokenBucket } from './rateLimit.js';

const DRAW_EVENTS = new Set(['draw_shape', 'update_shape', 'extend_stroke', 'update_view']);
const BOARD_EVENTS = new Set(['undo', 'redo', 'clear_canvas', 'add_blank_page', 'remove_page']);

export type Verdict = 'allow' | 'drop' | 'disconnect';

/** Rate limits the events of one connection. */
export class EventGuard {
  private draw: TokenBucket;
  private points: TokenBucket;
  private board: TokenBucket;
  private control: TokenBucket;
  private strikes: TokenBucket;

  constructor(now: () => number = Date.now) {
    this.draw = new TokenBucket(SOCKET_RATES.draw, now);
    this.points = new TokenBucket(SOCKET_RATES.points, now);
    this.board = new TokenBucket(SOCKET_RATES.board, now);
    this.control = new TokenBucket(SOCKET_RATES.control, now);
    this.strikes = new TokenBucket(SOCKET_RATES.strikes, now);
  }

  /** @param boardSize coordinates on the sender's board; large boards make undo and similar events cost more */
  check(event: string, payload: unknown, boardSize: number): Verdict {
    if (this.spend(event, payload, boardSize)) return 'allow';
    return this.strikes.take() ? 'drop' : 'disconnect';
  }

  private spend(event: string, payload: unknown, boardSize: number): boolean {
    if (DRAW_EVENTS.has(event)) return this.draw.take() && this.points.take(countPoints(payload));
    if (BOARD_EVENTS.has(event)) return this.board.take(1 + Math.floor(boardSize / 100_000));
    return this.control.take();
  }
}

function countPoints(payload: unknown): number {
  const points = (payload as { points?: unknown } | null | undefined)?.points;
  return Array.isArray(points) ? points.length : 0;
}
