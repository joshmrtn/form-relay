import { env } from 'cloudflare:workers';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from 'vitest';
import worker from '../src/index';
import { deliver, type Sink } from '../src/sinks';
import { createSubmission } from '../src/submission';
import { uniqueIp } from './ip';
import { failsWith, mockSiteverify, passes } from './siteverify';

const contact = {
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  message: 'Hello!\nSecond line.',
};
const json = { Accept: 'application/json' };

function send(
  fields: Record<string, string>,
  { logSubmissions = 'true', headers = json as Record<string, string> } = {}
): Promise<Response> {
  const request = new Request<unknown, IncomingRequestCfProperties>(
    'https://form-relay.test/contact',
    {
      method: 'POST',
      body: new URLSearchParams({
        'cf-turnstile-response': 'token',
        ...fields,
      }),
      headers: { 'CF-Connecting-IP': uniqueIp(), ...headers },
    }
  );
  return worker.fetch(request, {
    ...env,
    LOG_SUBMISSIONS: logSubmissions,
  } as Env);
}

describe('submissions', () => {
  let log: MockInstance<typeof console.log>;
  let errorLog: MockInstance<typeof console.error>;

  beforeEach(() => {
    mockSiteverify(passes);
    log = vi.spyOn(console, 'log').mockImplementation(() => {});
    errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  /** What the log sink printed. */
  const logged = () => log.mock.calls.map(([, text]) => JSON.parse(text));

  it('delivers exactly the documented fields', async () => {
    expect((await send(contact)).status).toBe(200);
    expect(logged()).toEqual([
      {
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        received_at: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
        source: new URL(env.SITE_URL).origin,
        ...contact,
        turnstile_verified: true,
      },
    ]);
  });

  it('marks submissions that Turnstile could not check', async () => {
    mockSiteverify(failsWith('internal-error'));
    expect((await send(contact)).status).toBe(200);
    expect(logged()).toMatchObject([{ turnstile_verified: false }]);
  });

  it('does not deliver spam, mistakes or rejected tokens', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect((await send({ ...contact, website: 'x' })).status).toBe(200);
    expect((await send({ ...contact, email: 'nope' })).status).toBe(422);
    mockSiteverify(failsWith('invalid-input-response'));
    expect((await send(contact)).status).toBe(403);
    expect(logged()).toEqual([]);
  });

  it('reports an error when no sink is configured', async () => {
    const res = await send(contact, { logSubmissions: 'false' });
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: 'delivery_failed' });
    expect(logged()).toEqual([]);
  });

  it('redirects a plain form post that was not delivered', async () => {
    const res = await send(contact, { logSubmissions: 'false', headers: {} });
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe(
      `${env.SITE_URL}/contact#form-error`
    );
  });

  describe('deliver', () => {
    const submission = createSubmission(contact, env.SITE_URL, true);
    const works = () => ({ name: 'works', deliver: vi.fn(async () => {}) });
    const fails: Sink = {
      name: 'fails',
      deliver: () => Promise.reject(new Error('offline')),
    };

    it('gives every sink the submission, even if one fails', async () => {
      const [first, last] = [works(), works()];
      expect(await deliver(submission, [first, fails, last])).toBe(true);
      expect(first.deliver).toHaveBeenCalledExactlyOnceWith(submission);
      expect(last.deliver).toHaveBeenCalledExactlyOnceWith(submission);
    });

    it('fails when every sink fails', async () => {
      expect(await deliver(submission, [fails, fails])).toBe(false);
    });

    it('logs which sink failed, without personal data', async () => {
      await deliver(submission, [fails]);
      const output = errorLog.mock.calls.flat().join(' ');
      expect(output).toContain('fails');
      expect(output).toContain(submission.id);
      for (const value of Object.values(contact)) {
        expect(output).not.toContain(value);
      }
    });
  });
});
