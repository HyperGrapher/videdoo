import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'electron-vite';
import { buildCsp } from './src/main/csp';

// One .env.local at the monorepo root. Only VITE_ variables are read, and they are baked into the
// bundles (main and preload included), so the packaged app needs no env file on the teacher's PC.
const envDir = resolve('../..');
const env = loadEnv('production', envDir, 'VITE_');

export default defineConfig({
  // Workspace packages are devDependencies, so they are bundled into main and preload.
  main: {
    envDir,
    envPrefix: 'VITE_',
    build: { rollupOptions: { input: { index: resolve('src/main/index.ts') } } },
  },
  preload: {
    envDir,
    envPrefix: 'VITE_',
    // Sandboxed preload scripts must be a single CommonJS file, so everything is bundled.
    build: {
      rollupOptions: {
        input: { index: resolve('src/preload/index.ts') },
        output: { format: 'cjs', entryFileNames: '[name].js' },
      },
    },
  },
  renderer: {
    root: resolve('src/renderer'),
    // One .env.local at the monorepo root (only VITE_ variables reach the renderer).
    envDir,
    resolve: { alias: { '~': resolve('src/renderer/src') } },
    build: { rollupOptions: { input: { index: resolve('src/renderer/index.html') } } },
    plugins: [
      tailwindcss(),
      react(),
      {
        // Production pages carry a strict CSP in a <meta> tag (also covers file://).
        // In dev the main process sends a looser header that allows Vite's HMR instead.
        name: 'videdoo-csp-meta',
        apply: 'build',
        transformIndexHtml: () => [
          {
            tag: 'meta',
            attrs: {
              'http-equiv': 'Content-Security-Policy',
              content: buildCsp({
                dev: false,
                convexUrl: env['VITE_CONVEX_URL'],
                sentryDsn: env['VITE_SENTRY_DSN'],
              }),
            },
            injectTo: 'head-prepend',
          },
        ],
      },
    ],
  },
});
