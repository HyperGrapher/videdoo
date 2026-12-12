import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'edge-runtime',
    env: { DEV_TOOLS: 'on' },
    server: { deps: { inline: ['convex-test'] } },
  },
});
