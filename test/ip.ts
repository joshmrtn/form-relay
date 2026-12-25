let count = 0;

/** A new address per request, so unrelated tests never share a rate limit. */
export function uniqueIp(): string {
  count += 1;
  return `2001:db8::${count.toString(16)}`;
}
