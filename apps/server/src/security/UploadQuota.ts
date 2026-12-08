import type { Room } from '../rooms/Room.js';
import { IP_LIMITS, ROOM_UPLOADS, SERVER_LIMITS } from './limits.js';
import { KeyedLimiter, TokenBucket } from './rateLimit.js';

/** Caps how much can be uploaded per room, per IP and in total. Counted when a link is issued. */
export class UploadQuota {
  private perIp = new KeyedLimiter(IP_LIMITS.uploadBytes);
  private site = new TokenBucket(SERVER_LIMITS.uploadBytes);

  /** Reserves space for a file. Returns a message for the user if it isn't allowed. */
  reserve(room: Room, ip: string, bytes: number): string | undefined {
    if (room.uploadCount >= ROOM_UPLOADS.files || room.uploadBytes + bytes > ROOM_UPLOADS.bytes) {
      return 'This room has reached its upload limit.';
    }
    if (!this.perIp.has(ip, bytes) || !this.site.has(bytes)) {
      return 'The daily upload limit has been reached. Try again later.';
    }
    this.perIp.take(ip, bytes);
    this.site.take(bytes);
    room.uploadCount += 1;
    room.uploadBytes += bytes;
    return undefined;
  }

  sweep(): void {
    this.perIp.sweep();
  }
}
