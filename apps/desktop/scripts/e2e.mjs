// Runs the Playwright `_electron` tests against the built app. On Linux without a display
// (CI, containers) it wraps the run in xvfb-run.
import { spawnSync } from 'node:child_process';

const args = ['exec', 'playwright', 'test', '--trace', 'off', ...process.argv.slice(2)];
const needsXvfb = process.platform === 'linux' && !process.env.DISPLAY;
const [cmd, cmdArgs] = needsXvfb ? ['xvfb-run', ['-a', 'pnpm', ...args]] : ['pnpm', args];

const result = spawnSync(cmd, cmdArgs, { stdio: 'inherit' });
process.exit(result.status ?? 1);
