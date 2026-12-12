/** A same-site path to return to after sign-in. Anything else (other sites, protocol-relative URLs) falls back. */
export function safeRedirect(value: unknown, fallback = '/app'): string {
  if (typeof value !== 'string') return fallback;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback;
  return value;
}
