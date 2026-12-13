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
  readonly VITE_WEB_URL?: string;
}
