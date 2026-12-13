/**
 * Where the app talks to. Set in the root .env.local (electron-vite reads it for main and preload
 * too, see electron.vite.config.ts): the Convex deployment and the web app's origin, whose
 * /desktop/sign-in page signs the teacher in.
 */
export interface DesktopConfig {
  convexUrl: string;
  webOrigin: string;
}

export function readConfig(env: Record<string, string | undefined>): DesktopConfig {
  return {
    convexUrl: (env['VITE_CONVEX_URL'] ?? '').replace(/\/$/, ''),
    webOrigin: (env['VITE_WEB_URL'] ?? 'http://localhost:3000').replace(/\/$/, ''),
  };
}
