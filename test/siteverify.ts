import { vi } from 'vitest';

/** Replaces outgoing requests, which are only ever made to Turnstile. */
export function mockSiteverify(answer: () => Response | Promise<Response>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async () => answer());
}

export const passes = () => Response.json({ success: true });

export const failsWith =
  (...codes: string[]) =>
  () =>
    Response.json({ success: false, 'error-codes': codes });
