import { readBody } from './body';
import { parseContact } from './contact';
import { withCors } from './cors';
import { respond, type ResponseBody } from './respond';
import { configuredSinks, deliver } from './sinks';
import { createSubmission } from './submission';
import { verifyTurnstile } from './turnstile';

const FORM_TYPES = ['application/x-www-form-urlencoded', 'multipart/form-data'];

/**
 * form-relay: receives contact form submissions from a static site and
 * passes them on to one or more sinks.
 */
export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url);

    if (pathname !== '/contact') {
      return new Response('Not found', { status: 404 });
    }
    const response =
      request.method === 'POST'
        ? await handleContact(request, env)
        : new Response('Method not allowed', {
            status: 405,
            headers: { Allow: 'POST' },
          });
    return withCors(request, env, response);
  },
} satisfies ExportedHandler<Env>;

async function handleContact(request: Request, env: Env): Promise<Response> {
  const reply = (status: number, body: ResponseBody) =>
    respond(request, env.SITE_URL, status, body);

  // Cloudflare always sets this header, and clients can't override it.
  const ip = request.headers.get('CF-Connecting-IP');

  // Checked before reading the body, so a flood costs as little as possible.
  const { success: withinLimit } = await env.RATE_LIMITER.limit({
    key: ip ?? 'unknown',
  });
  if (!withinLimit) return reply(429, { ok: false, error: 'rate_limited' });

  const contentType = request.headers.get('Content-Type') ?? '';
  const mediaType = contentType.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  if (!FORM_TYPES.includes(mediaType)) {
    return reply(415, { ok: false, error: 'unsupported_media_type' });
  }

  let form: FormData;
  try {
    const body = await readBody(request, env.MAX_BODY_BYTES);
    if (!body) return reply(413, { ok: false, error: 'too_large' });
    form = await new Response(body, {
      headers: { 'Content-Type': contentType },
    }).formData();
  } catch {
    return reply(400, { ok: false, error: 'bad_request' });
  }

  const result = parseContact(form);
  if (result.kind === 'invalid') {
    return reply(422, { ok: false, errors: result.errors });
  }

  // Spam gets the same answer as a real message, so bots can't tell.
  if (result.kind === 'spam') return reply(200, { ok: true });

  // Checked last, so a mistake in the form doesn't use up the token.
  const verdict = await verifyTurnstile(form, env.TURNSTILE_SECRET, ip);
  if (verdict === 'rejected') {
    return reply(403, { ok: false, error: 'turnstile_failed' });
  }

  // Accepts `unavailable` too: a Cloudflare outage shouldn't lose messages.
  const submission = createSubmission(
    result.contact,
    env.SITE_URL,
    verdict === 'verified'
  );
  if (!(await deliver(submission, configuredSinks(env)))) {
    return reply(502, { ok: false, error: 'delivery_failed' });
  }
  return reply(200, { ok: true });
}
