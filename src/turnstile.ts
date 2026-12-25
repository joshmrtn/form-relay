/** The field name Turnstile's widget adds to the form. */
export const TOKEN_FIELD = 'cf-turnstile-response';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const MAX_TOKEN_LENGTH = 2048;
const TIMEOUT_MS = 5000;

/** `unavailable` means Cloudflare gave no verdict, not that the token failed. */
export type Verdict = 'verified' | 'rejected' | 'unavailable';

interface VerifyResult {
  success: boolean;
  'error-codes'?: string[];
}

export async function verifyTurnstile(
  form: FormData,
  secret: string,
  ip: string | null
): Promise<Verdict> {
  const token = form.get(TOKEN_FIELD);
  if (
    typeof token !== 'string' ||
    token === '' ||
    token.length > MAX_TOKEN_LENGTH
  ) {
    return 'rejected';
  }

  let result: VerifyResult;
  try {
    const res = await fetch(VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        secret,
        response: token,
        remoteip: ip ?? undefined,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status >= 500) throw new Error(`status ${res.status}`);
    result = await res.json();
  } catch (error) {
    console.error('Turnstile is unavailable:', String(error));
    return 'unavailable';
  }

  if (result.success === true) return 'verified';

  const codes = result['error-codes'] ?? [];
  if (codes.includes('internal-error')) {
    console.error('Turnstile is unavailable: internal-error');
    return 'unavailable';
  }
  // A missing or wrong secret also ends up here, so the codes are worth logging.
  console.warn('Turnstile rejected a token:', codes.join(', '));
  return 'rejected';
}
