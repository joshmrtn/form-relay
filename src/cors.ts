/**
 * Lets pages on allowed origins read the response. This only controls who can
 * read it: other sites can still send a form, so it is not spam protection.
 */
export function withCors(
  request: Request,
  env: Env,
  response: Response
): Response {
  // Set even when the origin isn't allowed, so a cache never reuses one
  // site's answer for another.
  response.headers.append('Vary', 'Origin');

  const origin = request.headers.get('Origin');
  if (origin && isAllowed(origin, env)) {
    response.headers.set('Access-Control-Allow-Origin', origin);
  }
  return response;
}

function isAllowed(origin: string, env: Env): boolean {
  const extraOrigins: readonly string[] = env.EXTRA_ORIGINS;
  return (
    origin === new URL(env.SITE_URL).origin || extraOrigins.includes(origin)
  );
}
