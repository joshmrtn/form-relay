/** Maximum lengths, counted after trimming. */
export const LIMITS = { name: 100, email: 254, message: 5000 } as const;

/** Hidden from people by the site, so only bots fill it in. */
export const HONEYPOT_FIELD = 'website';

export type Contact = Record<keyof typeof LIMITS, string>;
export type FieldError = 'required' | 'too_long' | 'invalid';
export type FieldErrors = Partial<Record<keyof Contact, FieldError>>;

export type ParseResult =
  | { kind: 'valid'; contact: Contact }
  | { kind: 'invalid'; errors: FieldErrors }
  | { kind: 'spam' };

const CONTROL_OR_LINE_BREAK = /[\p{Cc}\p{Zl}\p{Zp}]/u;

// Only catches obvious typos: a real check would mean sending an email.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseContact(form: FormData): ParseResult {
  // Checked first, so a bot never learns which fields were wrong.
  if (form.get(HONEYPOT_FIELD)) return { kind: 'spam' };

  const contact: Contact = {
    name: readText(form, 'name'),
    email: readText(form, 'email'),
    message: readText(form, 'message'),
  };

  const errors: FieldErrors = {};
  for (const field of ['name', 'email', 'message'] as const) {
    const error = checkField(field, contact[field]);
    if (error) errors[field] = error;
  }

  return Object.keys(errors).length > 0
    ? { kind: 'invalid', errors }
    : { kind: 'valid', contact };
}

/** Missing fields and file uploads read as empty. */
function readText(form: FormData, field: keyof Contact): string {
  const value = form.get(field);
  if (typeof value !== 'string') return '';
  // Browsers submit line breaks as CRLF but count them as one character.
  return value.replaceAll('\r\n', '\n').trim();
}

function checkField(
  field: keyof Contact,
  value: string
): FieldError | undefined {
  if (value === '') return 'required';
  if (value.length > LIMITS[field]) return 'too_long';
  // Name and email may end up in email headers, so they must be one line.
  if (field !== 'message' && CONTROL_OR_LINE_BREAK.test(value)) {
    return 'invalid';
  }
  if (field === 'email' && !EMAIL.test(value)) return 'invalid';
  return undefined;
}
