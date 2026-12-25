import { env, exports } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { uniqueIp } from './ip';
import { mockSiteverify, passes } from './siteverify';

const url = 'https://form-relay.test';

const valid = {
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  message: 'Hello!',
  'cf-turnstile-response': 'token',
};

function multipart(fields: Record<string, string>): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return form;
}

function post(
  body?: BodyInit,
  headers: Record<string, string> = {}
): Promise<Response> {
  return exports.default.fetch(`${url}/contact`, {
    method: 'POST',
    body,
    headers: { 'CF-Connecting-IP': uniqueIp(), ...headers },
    redirect: 'manual',
  });
}

const json = { Accept: 'application/json' };

describe('form-relay', () => {
  beforeEach(() => void mockSiteverify(passes));
  afterEach(() => vi.restoreAllMocks());

  it('returns 404 for unknown paths', async () => {
    const res = await exports.default.fetch(`${url}/nope`);
    expect(res.status).toBe(404);
  });

  it('only allows POST on /contact', async () => {
    const res = await exports.default.fetch(`${url}/contact`);
    expect(res.status).toBe(405);
    expect(res.headers.get('Allow')).toBe('POST');
  });

  describe('when the client accepts JSON', () => {
    it.each([
      ['URL-encoded', () => new URLSearchParams(valid)],
      ['multipart', () => multipart(valid)],
    ])('accepts a valid %s form', async (_type, makeBody) => {
      const res = await post(makeBody(), json);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
    });

    it('answers 422 with an error code per invalid field', async () => {
      const body = new URLSearchParams({ ...valid, email: 'nope' });
      const res = await post(body, json);
      expect(res.status).toBe(422);
      expect(await res.json()).toEqual({
        ok: false,
        errors: { email: 'invalid' },
      });
    });

    it('answers 415 when the body is not a form', async () => {
      const res = await post(JSON.stringify(valid), {
        ...json,
        'Content-Type': 'application/json',
      });
      expect(res.status).toBe(415);
      expect(await res.json()).toEqual({
        ok: false,
        error: 'unsupported_media_type',
      });
      expect((await post(undefined, json)).status).toBe(415);
    });

    it('answers 400 when the form cannot be parsed', async () => {
      const res = await post('not multipart', {
        ...json,
        'Content-Type': 'multipart/form-data',
      });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ ok: false, error: 'bad_request' });
    });

    it('finds JSON in a longer Accept header', async () => {
      const res = await post(new URLSearchParams(valid), {
        Accept: 'text/plain, Application/JSON;q=0.9',
      });
      expect(res.status).toBe(200);
    });
  });

  describe('when the client does not ask for JSON', () => {
    const thanks = `${env.SITE_URL}/contact/thanks`;
    const formError = `${env.SITE_URL}/contact#form-error`;

    it.each([
      ['no Accept header', {}],
      ['the fetch default', { Accept: '*/*' }],
      ['a browser', { Accept: 'text/html,application/xhtml+xml,*/*;q=0.8' }],
    ])(
      'redirects a valid form to the thanks page: %s',
      async (_from, headers) => {
        const res = await post(new URLSearchParams(valid), headers);
        expect(res.status).toBe(303);
        expect(res.headers.get('Location')).toBe(thanks);
      }
    );

    it.each([
      ['invalid fields', () => new URLSearchParams({ name: 'Ada' }), {}],
      ['a body that is not a form', () => 'hi', {}],
      [
        'a form that cannot be parsed',
        () => 'not multipart',
        { 'Content-Type': 'multipart/form-data' },
      ],
    ])(
      'redirects back to the form for %s',
      async (_case, makeBody, headers) => {
        const res = await post(makeBody(), headers);
        expect(res.status).toBe(303);
        expect(res.headers.get('Location')).toBe(formError);
      }
    );
  });

  it.each([
    ['JSON', json],
    ['redirect', {}],
  ])(
    'answers a filled honeypot exactly like a valid form: %s',
    async (_mode, headers) => {
      const real = await post(new URLSearchParams(valid), headers);
      const spam = await post(new URLSearchParams({ website: 'x' }), headers);
      expect(spam.status).toBe(real.status);
      expect([...spam.headers]).toEqual([...real.headers]);
      expect(await spam.text()).toBe(await real.text());
    }
  );
});
