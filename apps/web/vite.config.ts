import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import tailwindcss from '@tailwindcss/vite';
import viteReact from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  // One .env.local at the monorepo root (only VITE_ variables reach the browser).
  envDir: fileURLToPath(new URL('../..', import.meta.url)),
  server: { port: 3000 },
  resolve: { tsconfigPaths: true },
  plugins: [
    tailwindcss(),
    tanstackStart(),
    // React's Vite plugin must come after Start's.
    viteReact(),
  ],
});
