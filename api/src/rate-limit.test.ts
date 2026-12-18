// rate-limit.test.ts
// End-to-end coverage of the auth rate limiter: it must charge one budget per
// client address, so a proxy in front of the API (where every socket peer is the
// proxy) does not collapse the instance into a single shared bucket.
import { describe, it, expect, beforeEach } from 'vitest';
import app from './server';
import { resetRateLimits } from './rate-limit';

function attemptLogin(ip: string): Promise<Response> {
  return app.fetch(
    new Request('http://localhost/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
      body: JSON.stringify({}), // invalid body → 400, but still counted by the limiter
    }),
  );
}

describe('auth rate limiting', () => {
  beforeEach(() => resetRateLimits());

  it('charges a distinct budget per forwarded client address', async () => {
    const A = '203.0.113.31';
    const B = '203.0.113.32';

    // Exhaust A's budget (50 requests per 10-minute window).
    let last = 0;
    for (let i = 0; i < 50; i++) {
      const res = await attemptLogin(A);
      last = res.status;
    }
    // All 50 were accepted past the limiter (rejected by validation, not 429).
    expect(last).toBe(400);

    // The 51st request from A trips the limit.
    expect((await attemptLogin(A)).status).toBe(429);

    // A different forwarded address has its own budget.
    expect((await attemptLogin(B)).status).toBe(400);
  });
});
