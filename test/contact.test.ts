import { describe, expect, it } from 'vitest';
import { LIMITS, parseContact } from '../src/contact';

const valid = {
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  message: 'Hello!\nSecond line.',
};

function parse(fields: Record<string, string>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return parseContact(form);
}

describe('parseContact', () => {
  it('accepts a valid submission', () => {
    expect(parse(valid)).toEqual({ kind: 'valid', contact: valid });
  });

  it('trims every field', () => {
    const padded = {
      name: `  ${valid.name} `,
      email: ` ${valid.email}\n`,
      message: `\n${valid.message}  `,
    };
    expect(parse(padded)).toEqual({ kind: 'valid', contact: valid });
  });

  it('reports every missing or blank field', () => {
    expect(parse({ name: '   ' })).toEqual({
      kind: 'invalid',
      errors: { name: 'required', email: 'required', message: 'required' },
    });
  });

  it('treats an uploaded file as a missing field', () => {
    const form = new FormData();
    form.set('name', valid.name);
    form.set('email', valid.email);
    form.set('message', new File(['hi'], 'message.txt'));
    expect(parseContact(form)).toEqual({
      kind: 'invalid',
      errors: { message: 'required' },
    });
  });

  it.each([
    ['name', (length: number) => 'a'.repeat(length)],
    ['email', (length: number) => 'a'.repeat(length - 6) + '@b.com'],
    ['message', (length: number) => 'a'.repeat(length)],
  ] as const)('enforces the %s length limit', (field, make) => {
    const max = LIMITS[field];
    expect(parse({ ...valid, [field]: make(max) }).kind).toBe('valid');
    expect(parse({ ...valid, [field]: make(max + 1) })).toEqual({
      kind: 'invalid',
      errors: { [field]: 'too_long' },
    });
  });

  it('counts a CRLF line break as one character', () => {
    const message = 'a\r\n'.repeat(LIMITS.message / 2 - 1) + 'ab';
    expect(parse({ ...valid, message }).kind).toBe('valid');
  });

  it.each(['Ada\nBcc: x@example.com', 'Ada\rL', 'Ada\u0000L', 'Ada\u2028L'])(
    'rejects line breaks and control characters in the name: %j',
    (name) => {
      expect(parse({ ...valid, name })).toEqual({
        kind: 'invalid',
        errors: { name: 'invalid' },
      });
    }
  );

  it.each([
    'ada',
    'ada@example',
    '@example.com',
    'ada@@example.com',
    'ada l@example.com',
    'ada@example.com\nBcc: x@example.com',
    'ada\u0000@example.com',
  ])('rejects a malformed email: %j', (email) => {
    expect(parse({ ...valid, email })).toEqual({
      kind: 'invalid',
      errors: { email: 'invalid' },
    });
  });

  it('flags a filled honeypot, even when other fields are invalid', () => {
    expect(parse({ ...valid, website: 'x' })).toEqual({ kind: 'spam' });
    expect(parse({ website: 'x' })).toEqual({ kind: 'spam' });
  });

  it('ignores an empty honeypot', () => {
    expect(parse({ ...valid, website: '' }).kind).toBe('valid');
  });
});
