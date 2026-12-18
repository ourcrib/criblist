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

/**
 * The client address a request is charged against. CribList runs behind a
 * reverse proxy (docker-compose / Traefik), so the socket peer is the proxy for
 * every client; keying on that would leave one shared bucket per route and let a
 * single client lock the whole instance out of login. Prefer the proxy-provided
 * `X-Forwarded-For` first hop — matching the access log (`request-log.ts`) —
 * with `X-Real-IP` and then the socket peer as fallbacks.
 */
export function clientIp(c: Context): string {
  const forwarded = c.req.header('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = c.req.header('x-real-ip');
  if (realIp) return realIp;
  try {
    const info = getConnInfo(c);
    const addr = info.remote.address as string | undefined;
    if (addr) return addr;
  } catch {
    // No socket (tests dispatch through app.fetch) — fall through.
  }
  return 'unknown';
}

/**
 * Middleware that rate-limits a single route. Buckets are keyed by
 * `method path ip`, so `/login` and `/register` each get their own budget, and
 * two distinct forwarded client addresses get two distinct budgets.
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

/** Test hook. */
export function resetRateLimits(): void {
  hits.clear();
}
