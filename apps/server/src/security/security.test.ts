import { describe, expect, it, vi } from 'vitest';
import { Room } from '../rooms/Room.js';
import { S3Storage } from '../storage/S3Storage.js';
import { clientIp, normalizeIp } from './clientIp.js';
import { ConnectionGate } from './ConnectionGate.js';
import { EventGuard } from './eventGuard.js';
import { IP_LIMITS, ROOM_UPLOADS } from './limits.js';
import { KeyedLimiter, TokenBucket } from './rateLimit.js';
import { UploadQuota } from './UploadQuota.js';

const MB = 1024 * 1024;

describe('rate limiting', () => {
  it('allows a burst, then refills over time', () => {
    let now = 0;
    const bucket = new TokenBucket({ burst: 3, perSecond: 2 }, () => now);
    expect([1, 2, 3, 4].map(() => bucket.take())).toEqual([true, true, true, false]);
    now = 500;
    expect(bucket.take()).toBe(true);
    expect(bucket.take()).toBe(false);
  });

  it('keeps keys apart and forgets idle ones', () => {
    let now = 0;
    const limiter = new KeyedLimiter({ burst: 1, perSecond: 1 }, () => now);
    expect(limiter.take('a')).toBe(true);
    expect(limiter.take('a')).toBe(false);
    expect(limiter.take('b')).toBe(true);
    now = 1000;
    limiter.sweep();
    expect(limiter.size).toBe(0);
  });
});

describe('client IP', () => {
  const req = (forwarded?: string) =>
    ({ headers: { 'x-forwarded-for': forwarded }, socket: { remoteAddress: '::ffff:10.0.0.1' } }) as never;

  it('uses the entry added by the proxy, not ones the client sent', () => {
    expect(clientIp(req('1.1.1.1, 2.2.2.2, 203.0.113.9'))).toBe('203.0.113.9');
    expect(clientIp(req())).toBe('10.0.0.1');
  });

  it('groups IPv6 addresses by /64', () => {
    expect(normalizeIp('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64');
    expect(normalizeIp('2001:0db8:0001:0002:bbbb:0:0:2')).toBe('2001:db8:1:2::/64');
    expect(normalizeIp('2001:db8::1')).toBe('2001:db8:0:0::/64');
  });
});

describe('EventGuard', () => {
  it('never drops a 240 Hz drawer', () => {
    let now = 0;
    const guard = new EventGuard(() => now);
    for (let frame = 0; frame < 240 * 60; frame++) {
      now += 1000 / 240;
      expect(guard.check('extend_stroke', { id: 'a', points: [1, 2, 3, 4, 5, 6, 7, 8] }, 0)).toBe('allow');
    }
  });

  it('drops but does not disconnect someone holding down undo', () => {
    let now = 0;
    const guard = new EventGuard(() => now);
    const verdicts = new Set<string>();
    for (let i = 0; i < 30 * 60; i++) {
      now += 1000 / 30;
      verdicts.add(guard.check('undo', undefined, 0));
    }
    expect([...verdicts].sort()).toEqual(['allow', 'drop']);
  });

  it('disconnects a flood, including unknown events', () => {
    const guard = new EventGuard(() => 0);
    const verdicts = Array.from({ length: 1000 }, () => guard.check('nonsense', undefined, 0));
    expect(verdicts).toContain('disconnect');
  });

  it('charges more for undo on a large board', () => {
    const guard = new EventGuard(() => 0);
    expect(guard.check('undo', undefined, 1_000_000)).toBe('allow');
    expect(guard.check('undo', undefined, 1_000_000)).toBe('drop');
  });
});

describe('ConnectionGate', () => {
  it('limits open connections per IP and frees them again', () => {
    vi.useFakeTimers();
    const gate = new ConnectionGate();
    for (let i = 0; i < IP_LIMITS.connections; i++) {
      expect(gate.allowConnection('a')).toBe(true);
      gate.opened('a');
    }
    vi.advanceTimersByTime(60_000);
    expect(gate.allowConnection('a')).toBe(false);
    expect(gate.allowConnection('b')).toBe(true);
    gate.closed('a');
    expect(gate.allowConnection('a')).toBe(true);
    vi.useRealTimers();
  });
});

describe('uploads', () => {
  it('limits files per room and bytes per IP', () => {
    const quota = new UploadQuota();
    const room = new Room('r');
    for (let i = 0; i < ROOM_UPLOADS.files; i++) expect(quota.reserve(room, 'a', 1)).toBeUndefined();
    expect(quota.reserve(room, 'a', 1)).toMatch(/room/);

    const bytes = 20 * MB;
    const refused = Array.from({ length: 60 }, (_, i) => quota.reserve(new Room(String(i)), 'b', bytes)).filter(Boolean);
    expect(refused).toHaveLength(60 - 51);
    expect(quota.reserve(new Room('c'), 'c', bytes)).toBeUndefined();
  });

  it('signs the file type and size into S3 links', async () => {
    vi.stubEnv('AWS_ACCESS_KEY_ID', 'test');
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'test');
    const target = await new S3Storage('bucket', 'us-east-2').createUpload('application/pdf', 123);
    expect(new URL(target.uploadUrl).searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;content-type;host');
    vi.unstubAllEnvs();
  });
});
