import { defineConfig } from '@playwright/test';

// Launches the built app (`pnpm build` first) with `_electron`. On Linux run under xvfb:
//   xvfb-run -a pnpm e2e
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: { trace: 'off' },
});
