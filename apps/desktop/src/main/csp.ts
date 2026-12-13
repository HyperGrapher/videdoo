export interface CspOptions {
  dev: boolean;
  /** The Convex deployment (https://x.convex.cloud): the studio talks to it over https and wss. A local backend (loopback http) is allowed too. */
  convexUrl?: string;
  /** The Sentry DSN, if error tracking is on: the renderer sends its reports to that host. */
  sentryDsn?: string;
}

/** R2 presigned links for lesson files (decks, photos, recordings later). */
const R2_ORIGINS = ['https://*.r2.cloudflarestorage.com', 'https://*.r2.dev'];

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * The page origin and socket origin of the Convex deployment: https and wss, or, for a local
 * backend on this machine (development and the e2e tests), http and ws. Any other plain-http
 * address is ignored.
 */
function convexOrigins(url: string | undefined): string[] {
  if (!url) return [];
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:') return [parsed.origin, `wss://${parsed.host}`];
    if (parsed.protocol === 'http:' && LOOPBACK_HOSTS.has(parsed.hostname)) {
      return [parsed.origin, `ws://${parsed.host}`];
    }
  } catch {
    // Not a url: nothing to allow.
  }
  return [];
}

/** The https origin an error report goes to, from a DSN like https://key@o1.ingest.sentry.io/42. */
export function sentryOrigin(dsn: string | undefined): string[] {
  if (!dsn) return [];
  try {
    const parsed = new URL(dsn);
    return parsed.protocol === 'https:' ? [parsed.origin] : [];
  } catch {
    return [];
  }
}

/**
 * Content-Security-Policy for the renderer.
 * Production: scripts only from the app itself, no plugins, no frames; connections only to the
 * Convex deployment and R2 links. Dev: Vite's HMR needs an inline preamble, websockets and the
 * dev server origin.
 */
export function buildCsp({ dev, convexUrl, sentryDsn }: CspOptions): string {
  const remote = [...convexOrigins(convexUrl), ...sentryOrigin(sentryDsn)];
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': dev ? ["'self'", "'unsafe-inline'"] : ["'self'"],
    // React and Base UI set style attributes; scripts stay strict.
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:', ...R2_ORIGINS],
    'font-src': ["'self'", 'data:'],
    'media-src': ["'self'", 'blob:', ...R2_ORIGINS],
    'connect-src': dev
      ? ["'self'", 'ws:', 'http:', ...remote, ...R2_ORIGINS]
      : ["'self'", ...remote, ...R2_ORIGINS],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'form-action': ["'none'"],
    'frame-src': ["'none'"],
    'worker-src': ["'self'", 'blob:'],
  };
  return Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources.join(' ')}`)
    .join('; ');
}
