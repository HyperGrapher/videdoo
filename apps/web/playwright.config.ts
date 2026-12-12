import { defineConfig, devices } from '@playwright/test';
import { loadRootEnv } from './e2e/support/env';

const PORT = 4173;

// Same variables as `pnpm dev`: the root .env.local, when it exists.
loadRootEnv();

export default defineConfig({
  testDir: './e2e',
  // The signed-in tests share two Clerk users, and Clerk rate-limits testing tokens: run one at a time.
  fullyParallel: false,
  workers: 1,
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'off',
    // Make "System" resolve to light unless a test says otherwise.
    colorScheme: 'light',
    // Set when the machine has a Chromium that is not the one this Playwright version downloads
    // (e.g. the Claude Code Web container: PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium).
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
      // Calls use Chromium's fake camera and microphone, and the permission prompt answers itself.
      args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
    },
  },
  projects: [
    // Signs the test users in once and saves their browser state (e2e/.auth, not committed).
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    {
      name: 'chromium',
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
      },
    },
  ],
  webServer: {
    // `pnpm e2e` builds first through Turborepo (see turbo.json); locally run `pnpm build` once.
    command: `pnpm exec vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
