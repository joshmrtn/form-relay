import { parseContact } from './contact';

const FORM_TYPES = ['application/x-www-form-urlencoded', 'multipart/form-data'];

/**
 * form-relay: receives contact form submissions from a static site and
 * passes them on (by email for now).
 *
 * Submissions are validated but not delivered anywhere yet.
 */
export default {
  async fetch(request): Promise<Response> {
    const { pathname } = new URL(request.url);

    if (pathname !== '/contact') {
      return new Response('Not found', { status: 404 });
    }
    if (request.method !== 'POST') {
      return new Response('Method not allowed', {
        status: 405,
        headers: { Allow: 'POST' },
      });
    }
    return handleContact(request);
  },
} satisfies ExportedHandler<Env>;

async function handleContact(request: Request): Promise<Response> {
  const contentType = request.headers.get('Content-Type') ?? '';
  const mediaType = contentType.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  if (!FORM_TYPES.includes(mediaType)) {
    return Response.json(
      { ok: false, error: 'unsupported_media_type' },
      { status: 415 }
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ ok: false, error: 'bad_request' }, { status: 400 });
  }

  const result = parseContact(form);
  if (result.kind === 'invalid') {
    return Response.json({ ok: false, errors: result.errors }, { status: 422 });
  }

  // Spam gets the same answer as a real message, so bots can't tell.
  return Response.json({ ok: true });
}
