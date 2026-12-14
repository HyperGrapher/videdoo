import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import tailwindcss from '@tailwindcss/vite';
import viteReact from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { nitro } from 'nitro/vite';
import { defineConfig, loadEnv } from 'vite';

// One .env.local at the monorepo root (only VITE_ variables reach the browser).
const envDir = fileURLToPath(new URL('../..', import.meta.url));

/** What Clerk's server code reads from process.env: the secret key (never sent to the browser) and the publishable key. */
const SERVER_ENV = ['CLERK_SECRET_KEY', 'VITE_CLERK_PUBLISHABLE_KEY'];

export default defineConfig(({ mode }) => {
  // Vite loads the root .env.local but only exposes VITE_ variables. Clerk's server code reads
  // its keys from process.env, so copy them over (a real environment variable wins).
  const env = loadEnv(mode, envDir, '');
  for (const name of SERVER_ENV) {
    if (env[name] && !process.env[name]) process.env[name] = env[name];
  }

  // TEST_UI=true (set it in Vercel's environment variables, or in .env.local) shows the testing
  // buttons; they are always on in `vite dev`. The server refuses them unless the Convex
  // deployment has TEST_UI=true too.
  const testUi = mode === 'development' || (process.env.TEST_UI ?? env.TEST_UI) === 'true';

  return {
    envDir,
    define: {
      __TEST_UI__: JSON.stringify(testUi),
      // Settings → About: the commit Vercel builds, else "dev".
      __APP_VERSION__: JSON.stringify((process.env.VERCEL_GIT_COMMIT_SHA ?? 'dev').slice(0, 7)),
    },
    server: { port: 3000 },
    resolve: { tsconfigPaths: true },
    plugins: [
      tailwindcss(),
      tanstackStart(),
      // Turns the server build into the host's format; on Vercel it writes .vercel/output.
      nitro(),
      // React's Vite plugin must come after Start's.
      viteReact(),
    ],
  };
});
