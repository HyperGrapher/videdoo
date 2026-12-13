/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_CONVEX_URL?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Replaced at build time by vite.config.ts: true when the testing buttons are switched on. */
declare const __TEST_UI__: boolean;
