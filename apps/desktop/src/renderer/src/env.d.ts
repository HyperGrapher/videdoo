/// <reference types="vite/client" />
import type { DesktopBridge } from '@videdoo/shared/desktop-bridge';

declare global {
  interface Window {
    /** Exposed by the preload script; absent in a plain browser tab (a mock is used then). */
    desktopBridge?: DesktopBridge;
  }
}

interface ImportMetaEnv {
  readonly VITE_CONVEX_URL?: string;
  /** Error tracking (Sentry). Empty means off. A browser DSN is public. */
  readonly VITE_SENTRY_DSN?: string;
  /** Name shown in error reports, e.g. staging or production. */
  readonly VITE_APP_ENV?: string;
  readonly VITE_WEB_URL?: string;
}
