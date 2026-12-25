import type { FieldErrors } from './contact';

const THANKS_PATH = '/contact/thanks';

// A fragment, not a query string: a static page can reveal the matching
// element with CSS `:target`, so the error shows without JavaScript.
const ERROR_PATH = '/contact#form-error';

export type ResponseBody =
  | { ok: true }
  | { ok: false; error: string }
  | { ok: false; errors: FieldErrors };

/**
 * Answers in JSON if the client asked for it, and otherwise redirects the
 * browser back to the site.
 *
 * `fetch` accepts any type by default, so scripts must set
 * `Accept: application/json` themselves to get JSON.
 */
export function respond(
  request: Request,
  siteUrl: string,
  status: number,
  body: ResponseBody
): Response {
  if (wantsJson(request)) return Response.json(body, { status });

  const path = body.ok ? THANKS_PATH : ERROR_PATH;
  return new Response(null, {
    status: 303,
    headers: { Location: new URL(path, siteUrl).href },
  });
}

function wantsJson(request: Request): boolean {
  const accept = request.headers.get('Accept') ?? '';
  return accept.toLowerCase().includes('application/json');
}
