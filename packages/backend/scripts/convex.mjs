// Runs the Convex CLI against the deployment named in the monorepo-root .env.local, if there is one.
// Without that file (Claude Code Web, CI) the CLI falls back to CONVEX_DEPLOY_KEY in the environment.
// Usage: node scripts/convex.mjs dev [--once]
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const rootEnv = fileURLToPath(new URL('../../../.env.local', import.meta.url));
const envArgs = existsSync(rootEnv) ? ['--env-file', rootEnv] : [];

const result = spawnSync('pnpm', ['exec', 'convex', ...process.argv.slice(2), ...envArgs], {
  stdio: 'inherit',
  shell: process.platform === 'win32', // pnpm is a .cmd shim on Windows
});
process.exit(result.status ?? 1);
