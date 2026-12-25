import { env, exports } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { uniqueIp } from './ip';
import { failsWith, mockSiteverify, passes } from './siteverify';

const valid = {
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  message: 'Hello!',
  'cf-turnstile-response': 'token',
};

function send(
  fields: Record<string, string>,
  headers: Record<string, string> = { Accept: 'application/json' }
): Promise<Response> {
  return exports.default.fetch('https://form-relay.test/contact', {
    method: 'POST',
    body: new URLSearchParams(fields),
    headers: { 'CF-Connecting-IP': uniqueIp(), ...headers },
    redirect: 'manual',
  });
}

describe('Turnstile', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('sends the token, secret and visitor IP to Cloudflare', async () => {
    const siteverify = mockSiteverify(passes);
    const res = await send(valid, {
      Accept: 'application/json',
      'CF-Connecting-IP': '203.0.113.7',
    });
    expect(res.status).toBe(200);
    expect(siteverify).toHaveBeenCalledOnce();
    const [url, init] = siteverify.mock.calls[0]!;
    expect(url).toBe(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify'
    );
    expect(JSON.parse(init?.body as string)).toEqual({
      secret: env.TURNSTILE_SECRET,
      response: 'token',
      remoteip: '203.0.113.7',
    });
  });

  it.each([
    ['missing', ''],
    ['too long', 'a'.repeat(2049)],
  ])('rejects a token that is %s without asking', async (_case, token) => {
    const siteverify = mockSiteverify(passes);
    const res = await send({ ...valid, 'cf-turnstile-response': token });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ ok: false, error: 'turnstile_failed' });
    expect(siteverify).not.toHaveBeenCalled();
  });

  it.each([
    'invalid-input-response',
    'timeout-or-duplicate',
    'invalid-input-secret',
  ])('rejects when Cloudflare answers %s', async (code) => {
    mockSiteverify(failsWith(code));
    const res = await send(valid);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ ok: false, error: 'turnstile_failed' });
  });

  it('redirects a rejected plain form post back to the form', async () => {
    mockSiteverify(failsWith('invalid-input-response'));
    const res = await send(valid, {});
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe(
      `${env.SITE_URL}/contact#form-error`
    );
  });

  it.each([
    ['cannot be reached', () => Promise.reject(new Error('network'))],
    ['has a server error', () => new Response('oops', { status: 503 })],
    ['does not answer in JSON', () => new Response('<html>')],
    ['reports an internal error', failsWith('internal-error')],
  ])('accepts the message when Cloudflare %s', async (_case, answer) => {
    mockSiteverify(answer);
    expect((await send(valid)).status).toBe(200);
  });

  it('only asks about forms that are otherwise valid', async () => {
    const siteverify = mockSiteverify(passes);
    expect((await send({ ...valid, email: 'nope' })).status).toBe(422);
    expect((await send({ ...valid, website: 'x' })).status).toBe(200);
    expect(siteverify).not.toHaveBeenCalled();
  });
});
