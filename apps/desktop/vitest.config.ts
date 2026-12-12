import { defineConfig } from 'vitest/config';

// Playwright specs live in e2e/ and run with `pnpm e2e`.
export default defineConfig({ test: { include: ['src/**/*.test.{ts,tsx}'] } });
