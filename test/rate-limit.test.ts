import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { uniqueIp } from './ip';

// Set in vitest.config.ts, so changing the real limit doesn't break this.
const LIMIT = 3;

// Bad requests count too, so an empty body is enough here.
function send(ip: string, headers: Record<string, string> = {}) {
  return exports.default.fetch('https://form-relay.test/contact', {
    method: 'POST',
    headers: { 'CF-Connecting-IP': ip, ...headers },
    redirect: 'manual',
  });
}

/** Enough posts to pass the limit even if a new period starts halfway. */
async function flood(ip: string, headers?: Record<string, string>) {
  const responses: Response[] = [];
  for (let i = 0; i < LIMIT * 2 + 1; i++) {
    responses.push(await send(ip, headers));
  }
  return responses;
}

describe('rate limit', () => {
  const json = { Accept: 'application/json' };

  it('blocks an address that posts too often, but not others', async () => {
    const responses = await flood(uniqueIp(), json);
    expect(responses[0]!.status).toBe(415);

    const blocked = responses.find((res) => res.status === 429);
    expect(blocked).toBeDefined();
    expect(blocked!.headers.get('Retry-After')).toBe('60');
    expect(await blocked!.json()).toEqual({ ok: false, error: 'rate_limited' });

    expect((await send(uniqueIp(), json)).status).toBe(415);
  });

  it('lets the site read the answer', async () => {
    const origin = new URL(env.SITE_URL).origin;
    const responses = await flood(uniqueIp(), { ...json, Origin: origin });
    const blocked = responses.find((res) => res.status === 429);
    expect(blocked?.headers.get('Access-Control-Allow-Origin')).toBe(origin);
  });

  it('redirects blocked plain form posts back to the form', async () => {
    const ip = uniqueIp();
    await flood(ip, json);
    const res = await send(ip);
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe(
      `${env.SITE_URL}/contact#form-error`
    );
  });
});
