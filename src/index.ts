import { parseContact } from './contact';
import { withCors } from './cors';
import { respond, type ResponseBody } from './respond';

const FORM_TYPES = ['application/x-www-form-urlencoded', 'multipart/form-data'];

/**
 * form-relay: receives contact form submissions from a static site and
 * passes them on (by email for now).
 *
 * Submissions are validated but not delivered anywhere yet.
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

  const contentType = request.headers.get('Content-Type') ?? '';
  const mediaType = contentType.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  if (!FORM_TYPES.includes(mediaType)) {
    return reply(415, { ok: false, error: 'unsupported_media_type' });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return reply(400, { ok: false, error: 'bad_request' });
  }

  const result = parseContact(form);
  if (result.kind === 'invalid') {
    return reply(422, { ok: false, errors: result.errors });
  }

  // Spam gets the same answer as a real message, so bots can't tell.
  return reply(200, { ok: true });
}
