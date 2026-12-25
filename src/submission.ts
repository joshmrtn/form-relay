import type { Contact } from './contact';

/** What every sink receives. The README documents it, so keep them in step. */
export interface Submission extends Contact {
  id: string;
  /** UTC, in ISO 8601 format. */
  received_at: string;
  /** Origin of the site the form lives on. */
  source: string;
  /** False when Cloudflare couldn't be reached to check the token. */
  turnstile_verified: boolean;
}

export function createSubmission(
  contact: Contact,
  siteUrl: string,
  turnstileVerified: boolean
): Submission {
  return {
    id: crypto.randomUUID(),
    received_at: new Date().toISOString(),
    // Not the Origin header, which can be missing or faked.
    source: new URL(siteUrl).origin,
    name: contact.name,
    email: contact.email,
    message: contact.message,
    turnstile_verified: turnstileVerified,
  };
}
