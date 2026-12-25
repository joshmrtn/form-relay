import { env, exports } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIMITS } from '../src/contact';
import { uniqueIp } from './ip';
import { mockSiteverify, passes } from './siteverify';

const MAX = env.MAX_BODY_BYTES;
const json = { Accept: 'application/json' };

const valid = {
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  message: 'Hello!',
  'cf-turnstile-response': 'token',
};

/** A valid form of exactly `size` bytes, padded with a field that's ignored. */
function formOfSize(size: number): string {
  const form = `${new URLSearchParams(valid)}&padding=`;
  return form + 'a'.repeat(size - form.length);
}

/** Sends the text in pieces, without stating its size. */
function stream(text: string): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  let start = 0;
  return new ReadableStream({
    pull(controller) {
      if (start >= bytes.length) return controller.close();
      controller.enqueue(bytes.slice(start, start + 10_000));
      start += 10_000;
    },
  });
}

function post(body: BodyInit, headers: Record<string, string> = json) {
  return exports.default.fetch('https://form-relay.test/contact', {
    method: 'POST',
    body,
    headers: {
      'CF-Connecting-IP': uniqueIp(),
      'Content-Type': 'application/x-www-form-urlencoded',
      ...headers,
    },
    redirect: 'manual',
  });
}

describe('body size limit', () => {
  beforeEach(() => void mockSiteverify(passes));
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['text', (text: string) => text],
    ['a stream of unknown size', stream],
  ])('accepts a body at the limit but not over it: %s', async (_, makeBody) => {
    expect((await post(makeBody(formOfSize(MAX)))).status).toBe(200);

    const res = await post(makeBody(formOfSize(MAX + 1)));
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ ok: false, error: 'too_large' });
  });

  it('refuses a body by its stated size', async () => {
    // The real body is small, so only the header can cause this answer.
    const res = await post(new URLSearchParams(valid).toString(), {
      ...json,
      'Content-Length': String(MAX + 1),
    });
    expect(res.status).toBe(413);
  });

  it('redirects a plain form post that is too large', async () => {
    const res = await post(formOfSize(MAX + 1), {});
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe(
      `${env.SITE_URL}/contact#form-error`
    );
  });

  it('has room for the longest valid form', async () => {
    // These take the most space: 9 bytes per character once URL-encoded.
    const form = new URLSearchParams({
      name: 'あ'.repeat(LIMITS.name),
      email: 'あ'.repeat(LIMITS.email - 6) + '@b.com',
      message: 'あ'.repeat(LIMITS.message),
      // The longest token Turnstile gives out.
      'cf-turnstile-response': 'a'.repeat(2048),
    });
    expect((await post(form.toString())).status).toBe(200);
  });
});
