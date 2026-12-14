/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_CONVEX_URL?: string;
  /** Error tracking (Sentry). Empty means off. A browser DSN is public. */
  readonly VITE_SENTRY_DSN?: string;
  /** Name shown in error reports, e.g. staging or production. */
  readonly VITE_APP_ENV?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Replaced at build time by vite.config.ts: true when the testing buttons are switched on. */
declare const __TEST_UI__: boolean;
declare const __APP_VERSION__: string;
