export interface CspOptions {
  dev: boolean;
  /** The Convex deployment (https://x.convex.cloud): the studio talks to it over https and wss. */
  convexUrl?: string;
}

/** R2 presigned links for lesson files (decks, photos, recordings later). */
const R2_ORIGINS = ['https://*.r2.cloudflarestorage.com', 'https://*.r2.dev'];

function websocketOrigin(httpsUrl: string): string | null {
  try {
    const url = new URL(httpsUrl);
    return url.protocol === 'https:' ? `wss://${url.host}` : null;
  } catch {
    return null;
  }
}

function httpsOrigin(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.origin : null;
  } catch {
    return null;
  }
}

/**
 * Content-Security-Policy for the renderer.
 * Production: scripts only from the app itself, no plugins, no frames; connections only to the
 * Convex deployment and R2 links. Dev: Vite's HMR needs an inline preamble, websockets and the
 * dev server origin.
 */
export function buildCsp({ dev, convexUrl }: CspOptions): string {
  const convex = httpsOrigin(convexUrl);
  const convexSocket = convex ? websocketOrigin(convex) : null;
  const remote = [...(convex ? [convex] : []), ...(convexSocket ? [convexSocket] : [])];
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
