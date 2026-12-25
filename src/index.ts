/**
 * form-relay: receives contact form submissions from a static site and
 * passes them on (by email for now).
 *
 * This is the initial scaffold. `POST /contact` is not implemented yet.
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
    return new Response('Not implemented', { status: 501 });
  },
} satisfies ExportedHandler<Env>;
