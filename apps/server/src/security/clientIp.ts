import type { IncomingMessage } from 'node:http';
import { isIPv6 } from 'node:net';

/**
 * The address to rate limit by. Our proxy (CloudFront or nginx) appends the
 * real client to X-Forwarded-For; earlier entries come from the client and can be faked.
 */
export function clientIp(req: Pick<IncomingMessage, 'headers' | 'socket'>): string {
  const header = req.headers['x-forwarded-for'];
  const forwarded = (Array.isArray(header) ? header.join(',') : header)?.split(',').at(-1)?.trim();
  return normalizeIp(forwarded || req.socket.remoteAddress || 'unknown');
}

/** One IPv6 customer usually gets a whole /64, so those count as a single address. */
export function normalizeIp(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1]!;
  if (!isIPv6(ip)) return ip;
  const [head = '', tail] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const missing = tail === undefined ? 0 : 8 - left.length - right.length;
  const groups = [...left, ...Array<string>(Math.max(0, missing)).fill('0'), ...right];
  return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':')}::/64`;
}
