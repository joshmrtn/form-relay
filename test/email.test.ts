import { env } from 'cloudflare:workers';
import { describe, expect, it, vi } from 'vitest';
import { emailSink } from '../src/email';
import { configuredSinks } from '../src/sinks';
import { createSubmission } from '../src/submission';

const contact = {
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  message: 'Hello!\nSecond line.',
};
const FROM = 'contact@example.com';
const TO = 'owner@example.com';

function setup(
  send: SendEmail['send'] = vi.fn(async () => ({ messageId: '1' }))
) {
  return { send, sink: emailSink({ send }, FROM, TO) };
}

describe('email sink', () => {
  it('sends the submission, with replies going to the visitor', async () => {
    const { send, sink } = setup();
    const submission = createSubmission(contact, env.SITE_URL, true);
    await sink.deliver(submission);
    expect(send).toHaveBeenCalledExactlyOnceWith({
      from: FROM,
      to: TO,
      replyTo: { name: contact.name, email: contact.email },
      subject: 'Contact form: Ada Lovelace',
      text: [
        'Name: Ada Lovelace',
        'Email: ada@example.com',
        `Site: ${submission.source}`,
        `Received: ${submission.received_at}`,
        `ID: ${submission.id}`,
        '',
        'Hello!\nSecond line.',
      ].join('\n'),
    });
  });

  it('warns when Turnstile could not check the message', async () => {
    const { send, sink } = setup();
    await sink.deliver(createSubmission(contact, env.SITE_URL, false));
    expect(send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ text: expect.stringMatching(/^Warning: /) })
    );
  });

  it.each([
    [{ code: 'E_DELIVERY_FAILED' }, 'E_DELIVERY_FAILED'],
    [{}, 'unknown email error'],
  ])('fails with only the error code: %j', async (extra, expected) => {
    const error = Object.assign(new Error(`no: ${contact.email}`), extra);
    const { sink } = setup(vi.fn(() => Promise.reject(error)));
    await expect(
      sink.deliver(createSubmission(contact, env.SITE_URL, true))
    ).rejects.toThrow(new Error(expected));
  });

  it('is on only when EMAIL_TO is set', () => {
    const names = (to: string) =>
      configuredSinks({ ...env, EMAIL_TO: to } as Env).map(({ name }) => name);
    expect(names(TO)).toContain('email');
    expect(names('')).not.toContain('email');
  });
});
