// rate-limit.ts
// A small in-memory, per-IP rate limit for the authentication endpoints. It is
// a brute-force guard rail, not a billing meter: one IP is allowed a handful of
// attempts per window before the endpoint starts answering 429.
//
// Like mcp/rate-limit.ts, the counter is per-process: a multi-replica deployment
// shares the limit across its replicas only if the address sits behind a proxy
// that pins one replica, and a dedicated anti-abuse layer would be the right home
// for anything stronger.
import type { Context, Next } from 'hono';
import { getConnInfo } from '@hono/node-server/conninfo';

const WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS = 50;

const hits = new Map<string, number[]>();

function clientIp(c: Context): string {
  // Prefer the true socket peer, which a client cannot forge. Fall back to the
  // proxy headers the way the access log does (tests dispatch through app.fetch
  // and have no socket).
  try {
    const info = getConnInfo(c);
    const addr = info.remote.address as string | undefined;
    if (addr) return addr;
  } catch {
    // No socket — fall through to headers.
  }
  const forwarded = c.req.header('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return c.req.header('x-real-ip') ?? 'unknown';
}

/**
 * Middleware that rate-limits a single route. Buckets are keyed by
 * `method path ip`, so `/login` and `/register` each get their own budget.
 */
export function authRateLimiter() {
  return async (c: Context, next: Next): Promise<Response | void> => {
    const key = `${c.req.method} ${c.req.path} ${clientIp(c)}`;
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
    if (recent.length >= MAX_REQUESTS) {
      return c.json({ error: 'Too many attempts, please try again shortly' }, 429);
    }
    recent.push(now);
    hits.set(key, recent);

    // Opportunistic sweep so a long-lived process does not accumulate dead keys.
    if (hits.size > 2000) {
      for (const [k, times] of hits) {
        if (times.length === 0 || now - times[times.length - 1]! >= WINDOW_MS) hits.delete(k);
      }
    }
    return next();
  };
}
