import { exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

const url = 'https://form-relay.test';

const valid = {
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  message: 'Hello!',
};

function multipart(fields: Record<string, string>): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return form;
}

function post(body?: BodyInit, contentType?: string): Promise<Response> {
  return exports.default.fetch(`${url}/contact`, {
    method: 'POST',
    body,
    headers: contentType ? { 'Content-Type': contentType } : {},
  });
}

describe('form-relay', () => {
  it('returns 404 for unknown paths', async () => {
    const res = await exports.default.fetch(`${url}/nope`);
    expect(res.status).toBe(404);
  });

  it('only allows POST on /contact', async () => {
    const res = await exports.default.fetch(`${url}/contact`);
    expect(res.status).toBe(405);
    expect(res.headers.get('Allow')).toBe('POST');
  });

  it.each([
    ['URL-encoded', () => new URLSearchParams(valid)],
    ['multipart', () => multipart(valid)],
  ])('accepts a valid %s form', async (_type, makeBody) => {
    const res = await post(makeBody());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('answers 422 with an error code per invalid field', async () => {
    const res = await post(new URLSearchParams({ ...valid, email: 'nope' }));
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({
      ok: false,
      errors: { email: 'invalid' },
    });
  });

  it('answers a filled honeypot exactly like a valid form', async () => {
    const real = await post(new URLSearchParams(valid));
    const spam = await post(new URLSearchParams({ website: 'x' }));
    expect(spam.status).toBe(real.status);
    expect([...spam.headers]).toEqual([...real.headers]);
    expect(await spam.text()).toBe(await real.text());
  });

  it('answers 415 when the body is not a form', async () => {
    const json = await post(JSON.stringify(valid), 'application/json');
    expect(json.status).toBe(415);
    const empty = await post();
    expect(empty.status).toBe(415);
  });

  it('answers 400 when the form cannot be parsed', async () => {
    const res = await post('not multipart', 'multipart/form-data');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: 'bad_request' });
  });
});
