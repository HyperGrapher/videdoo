import { createMockBridge } from '@videdoo/media';

// The renderer never touches Node: it talks to the main process only through window.desktopBridge.
// In a plain browser tab (development, tests) an in-memory mock stands in.
export const bridge = window.desktopBridge ?? createMockBridge();

/** The web app's address for "On the website" links. */
export const WEB_ORIGIN = (import.meta.env.VITE_WEB_URL || 'http://localhost:3000').replace(
  /\/$/,
  '',
);
