/**
 * Reads the request body, or returns `undefined` if it's over `maxBytes`.
 * Stops as soon as the limit is passed, so the rest is never held in memory.
 */
export async function readBody(
  request: Request,
  maxBytes: number
): Promise<Blob | undefined> {
  // Refuses most large bodies without reading them. Not every request states
  // its size, so the bytes are counted below too.
  if (Number(request.headers.get('Content-Length')) > maxBytes) {
    return undefined;
  }

  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > maxBytes) return undefined;
    chunks.push(chunk);
  }
  return new Blob(chunks);
}
