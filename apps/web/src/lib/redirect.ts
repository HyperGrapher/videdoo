const BASE = 'https://x.invalid';

function hasControlOrSpace(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code <= 0x1f || code === 0x7f || /\s/.test(char)) return true;
  }
  return false;
}

/**
 * A same-site path to return to after sign-in. Anything else (other sites, protocol-relative URLs,
 * values with whitespace or control characters, which browsers strip before parsing) falls back.
 */
export function safeRedirect(value: unknown, fallback = '/app'): string {
  if (typeof value !== 'string') return fallback;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback;
  if (hasControlOrSpace(value)) return fallback;
  try {
    if (new URL(value, BASE).origin !== BASE) return fallback;
  } catch {
    return fallback;
  }
  return value;
}
