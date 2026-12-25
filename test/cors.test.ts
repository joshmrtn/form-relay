import { env, exports } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { uniqueIp } from './ip';
import { mockSiteverify, passes } from './siteverify';

const siteOrigin = new URL(env.SITE_URL).origin;

function send(origin?: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers({
    Accept: 'application/json',
    'CF-Connecting-IP': uniqueIp(),
  });
  if (origin !== undefined) headers.set('Origin', origin);
  return exports.default.fetch('https://form-relay.test/contact', {
    method: 'POST',
    body: new URLSearchParams({
      name: 'Ada',
      email: 'ada@example.com',
      message: 'Hello!',
      'cf-turnstile-response': 'token',
    }),
    headers,
    ...init,
  });
}

describe('CORS', () => {
  beforeEach(() => void mockSiteverify(passes));
  afterEach(() => vi.restoreAllMocks());

  it.each([siteOrigin, ...env.EXTRA_ORIGINS])('allows %s', async (origin) => {
    const res = await send(origin);
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    expect(res.headers.get('Vary')).toBe('Origin');
  });

  it.each([
    ['an unknown origin', 'https://unknown.example'],
    ['the site as a prefix', `${siteOrigin}.unknown.example`],
    ['a subdomain', siteOrigin.replace('://', '://sub.')],
    ['another scheme', siteOrigin.replace('https:', 'http:')],
    ['another port', `${siteOrigin}:8443`],
    ['an opaque origin', 'null'],
    ['no origin', undefined],
  ])('does not allow %s', async (_case, origin) => {
    const res = await send(origin);
    expect(res.status).toBe(200);
    expect(res.headers.has('Access-Control-Allow-Origin')).toBe(false);
    expect(res.headers.get('Vary')).toBe('Origin');
  });

  it('lets the site read errors too', async () => {
    const res = await send(siteOrigin, { body: new URLSearchParams() });
    expect(res.status).toBe(422);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(siteOrigin);
  });
});
