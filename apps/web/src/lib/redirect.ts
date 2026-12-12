const BASE = 'https://x.invalid';

/**
 * A same-site path to return to after sign-in. Anything else (other sites, protocol-relative URLs,
 * values with whitespace or control characters, which browsers strip before parsing) falls back.
 */
export function safeRedirect(value: unknown, fallback = '/app'): string {
  if (typeof value !== 'string') return fallback;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback;
  if (/[\u0000-\u001F\u007F\s]/.test(value)) return fallback;
  try {
    if (new URL(value, BASE).origin !== BASE) return fallback;
  } catch {
    return fallback;
  }
  return value;
}
