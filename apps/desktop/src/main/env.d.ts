/// <reference types="electron-vite/node" />

interface ImportMetaEnv {
  readonly VITE_CONVEX_URL?: string;
  readonly VITE_WEB_URL?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
