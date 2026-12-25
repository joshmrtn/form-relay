import { exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

const url = 'https://form-relay.test';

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

  it('answers POST /contact with 501 until it is implemented', async () => {
    const res = await exports.default.fetch(`${url}/contact`, {
      method: 'POST',
    });
    expect(res.status).toBe(501);
  });
});
