import { IP_LIMITS, SERVER_LIMITS } from './limits.js';
import { KeyedLimiter } from './rateLimit.js';

/** Decides whether a new connection or room is allowed, per IP and for the whole server. */
export class ConnectionGate {
  private open = new Map<string, number>();
  private total = 0;
  private newConnections = new KeyedLimiter(IP_LIMITS.newConnections);
  private newRooms = new KeyedLimiter(IP_LIMITS.newRooms);

  allowConnection(ip: string): boolean {
    if (this.total >= SERVER_LIMITS.connections) return false;
    if ((this.open.get(ip) ?? 0) >= IP_LIMITS.connections) return false;
    return this.newConnections.take(ip);
  }

  allowNewRoom(ip: string): boolean {
    return this.newRooms.take(ip);
  }

  opened(ip: string): void {
    this.total += 1;
    this.open.set(ip, (this.open.get(ip) ?? 0) + 1);
  }

  closed(ip: string): void {
    this.total -= 1;
    const left = (this.open.get(ip) ?? 1) - 1;
    if (left > 0) this.open.set(ip, left);
    else this.open.delete(ip);
  }

  sweep(): void {
    this.newConnections.sweep();
    this.newRooms.sweep();
  }
}
