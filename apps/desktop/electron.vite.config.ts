import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import { buildCsp } from './src/main/csp';

export default defineConfig({
  // Workspace packages are devDependencies, so they are bundled into main and preload.
  main: {
    build: { rollupOptions: { input: { index: resolve('src/main/index.ts') } } },
  },
  preload: {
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
    envDir: resolve('../..'),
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
            attrs: { 'http-equiv': 'Content-Security-Policy', content: buildCsp({ dev: false }) },
            injectTo: 'head-prepend',
          },
        ],
      },
    ],
  },
});
