// Runs the Convex CLI against the deployment named in the monorepo-root .env.local, if there is one.
// Without that file (Claude Code Web, CI) the CLI falls back to CONVEX_DEPLOY_KEY in the environment.
// Usage: node scripts/convex.mjs dev [--once]
//
// The CLI is started with node directly: `pnpm exec` would swallow `--env-file` as its own option.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootEnv = fileURLToPath(new URL('../../../.env.local', import.meta.url));
const envArgs = existsSync(rootEnv) ? ['--env-file', rootEnv] : [];
// The package's `exports` hide bin/main.js, so find it next to package.json.
const convexDir = dirname(createRequire(import.meta.url).resolve('convex/package.json'));
const convexBin = join(convexDir, 'bin', 'main.js');

const result = spawnSync(process.execPath, [convexBin, ...process.argv.slice(2), ...envArgs], {
  stdio: 'inherit',
});
process.exit(result.status ?? 1);
