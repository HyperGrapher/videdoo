// A throwaway Convex backend on this machine, for the e2e tests.
//
// The tests create and delete users and need an empty marketplace, so they must not share the cloud
// dev deployment (which holds demo data and is used by other people and sessions). This starts the
// open-source local backend through the Convex CLI's anonymous mode, which needs no account and no
// deploy key, sets the environment variables the app reads, and pushes the functions.
//
// Usage (from anywhere):
//   node scripts/local-backend.mjs start [--github-env]   start it and print how to reach it
//   node scripts/local-backend.mjs stop                   stop it
//   node scripts/local-backend.mjs run -- <command...>    start it, run the command, stop it
//
// `start` prints LOCAL_CONVEX_URL, LOCAL_CONVEX_SITE_URL and LOCAL_CONVEX_ADMIN_KEY. With
// --github-env it appends them to $GITHUB_ENV (and masks the key) instead. `run` hands the command
// VITE_CONVEX_URL, VITE_CONVEX_SITE_URL, CONVEX_DEPLOY_KEY and E2E_R2_FAKE, which the tests read.
// Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET to use a real bucket.
//
// The Clerk issuer is taken from CLERK_JWT_ISSUER_DOMAIN, or worked out from
// VITE_CLERK_PUBLISHABLE_KEY (the key is the base64 of the Frontend API host).
import { spawn, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';

const backendDir = fileURLToPath(new URL('..', import.meta.url));
const stateDir = join(backendDir, '.convex');
const logFile = join(stateDir, 'local-backend.log');
const pidFile = join(stateDir, 'local-backend.pid');
const settingsFile = join(stateDir, 'local-backend.deployment.env');
const projectEnv = join(backendDir, '.env.local');
const savedProjectEnv = join(stateDir, 'project-env.saved');
const configFile = join(stateDir, 'local', 'default', 'config.json');

const READY_TIMEOUT_MS = 240_000; // the first start downloads the backend binary
const convexDir = dirname(createRequire(import.meta.url).resolve('convex/package.json'));
const convexBin = join(convexDir, 'bin', 'main.js');

/** The environment for the Convex CLI: no cloud deployment, no account, anonymous local mode. */
function cliEnv() {
  const env = { ...process.env, CONVEX_AGENT_MODE: 'anonymous', CI: process.env.CI ?? '1' };
  for (const name of ['CONVEX_DEPLOY_KEY', 'CONVEX_URL', 'CONVEX_SELF_HOSTED_URL'])
    delete env[name];
  delete env.CONVEX_DEPLOYMENT;
  // Once the deployment exists, name it: the CLI cannot find it without a pin.
  if (existsSync(configFile)) env.CONVEX_DEPLOYMENT = `anonymous:${readConfig().deploymentName}`;
  return env;
}

function convexArgs(args) {
  return [convexBin, ...args];
}

/**
 * The CLI reads packages/backend/.env.local, and a developer's copy may pin a cloud deployment.
 * Set it aside while the local backend runs (the CLI writes its own there); `stop` puts it back.
 */
function setProjectEnvAside() {
  if (existsSync(savedProjectEnv) || !existsSync(projectEnv)) return;
  copyFileSync(projectEnv, savedProjectEnv);
  rmSync(projectEnv);
}

function restoreProjectEnv() {
  if (existsSync(savedProjectEnv)) {
    copyFileSync(savedProjectEnv, projectEnv);
    rmSync(savedProjectEnv);
  } else if (existsSync(projectEnv) && /anonymous:/.test(readFileSync(projectEnv, 'utf8'))) {
    rmSync(projectEnv);
  }
}

function clerkIssuer() {
  const explicit = process.env.CLERK_JWT_ISSUER_DOMAIN;
  if (explicit) return explicit;
  const key = process.env.VITE_CLERK_PUBLISHABLE_KEY ?? '';
  const host = Buffer.from(key.split('_')[2] ?? '', 'base64')
    .toString()
    .replace(/\$$/, '');
  if (!host.includes('.')) {
    throw new Error(
      'Set CLERK_JWT_ISSUER_DOMAIN or VITE_CLERK_PUBLISHABLE_KEY for the local backend.',
    );
  }
  return `https://${host}`;
}

const R2_NAMES = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'];

/** True when all four R2 variables are in the environment, so the real bucket is used. */
function hasRealR2() {
  return R2_NAMES.every((name) => Boolean(process.env[name]));
}

/**
 * The variables the deployment reads. Without real R2 keys, dummy ones let the app sign upload URLs
 * (signing never contacts R2) and the tests intercept the upload; only the R2 round-trip test needs
 * the real bucket and skips itself when E2E_R2_FAKE=1.
 */
function deploymentSettings() {
  const r2 = hasRealR2()
    ? Object.fromEntries(R2_NAMES.map((name) => [name, process.env[name]]))
    : Object.fromEntries(R2_NAMES.map((name) => [name, 'e2e']));
  return {
    CLERK_JWT_ISSUER_DOMAIN: clerkIssuer(),
    DEV_TOOLS: 'on',
    APP_URL: 'http://localhost:4173',
    // Recordings are played through the media Worker's signed links; the playback test serves
    // them itself under this address with this secret (apps/web/e2e/playback.spec.ts).
    R2_PUBLIC_MEDIA_BASE: 'http://media.e2e.test',
    MEDIA_TOKEN_SECRET: 'e2e-only-media-secret-for-the-throwaway-backend',
    ...r2,
    // No RESEND_API_KEY and no CF_TURN_*: e-mail is skipped and calls use public STUN.
  };
}

function readConfig() {
  return JSON.parse(readFileSync(configFile, 'utf8'));
}

function stripAnsi(text) {
  return stripVTControlCharacters(text);
}

function tailLog(lines = 25) {
  if (!existsSync(logFile)) return '(no log)';
  return stripAnsi(readFileSync(logFile, 'utf8')).trim().split('\n').slice(-lines).join('\n');
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function stop() {
  await stopProcess();
  restoreProjectEnv();
}

async function stopProcess() {
  if (!existsSync(pidFile)) return;
  const pid = Number(readFileSync(pidFile, 'utf8'));
  rmSync(pidFile, { force: true });
  if (!pid || !isAlive(pid)) return;
  // The CLI runs in its own process group together with the backend it started.
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGKILL']) {
    try {
      process.kill(-pid, signal);
    } catch {
      return;
    }
    for (let i = 0; i < 20; i += 1) {
      if (!isAlive(pid)) return;
      await sleep(250);
    }
  }
}

async function start() {
  mkdirSync(stateDir, { recursive: true });
  await stopProcess();
  const settings = deploymentSettings();
  setProjectEnvAside();
  writeFileSync(
    settingsFile,
    Object.entries(settings)
      .map(([name, value]) => `${name}=${value}`)
      .join('\n') + '\n',
  );

  // Only `convex dev` can create the anonymous deployment. Its first push fails because
  // CLERK_JWT_ISSUER_DOMAIN is not set yet; that is expected and the deployment exists afterwards.
  if (!existsSync(configFile)) {
    spawnSync(
      process.execPath,
      convexArgs(['dev', '--once', '--codegen', 'disable', '--typecheck', 'disable']),
      {
        cwd: backendDir,
        env: cliEnv(),
        encoding: 'utf8',
      },
    );
    if (!existsSync(configFile))
      throw new Error('The local Convex deployment could not be created.');
  }
  // `env set` works while the backend is stopped.
  const envSet = spawnSync(
    process.execPath,
    convexArgs(['env', 'set', '--force', '--from-file', settingsFile]),
    { cwd: backendDir, env: cliEnv(), encoding: 'utf8' },
  );
  if (envSet.status !== 0) {
    throw new Error(
      `Setting the local deployment's variables failed:\n${stripAnsi(envSet.stdout + envSet.stderr)}`,
    );
  }

  const log = openSync(logFile, 'w');
  const child = spawn(
    process.execPath,
    convexArgs(['dev', '--tail-logs', 'disable', '--typecheck', 'disable', '--codegen', 'disable']),
    { cwd: backendDir, env: cliEnv(), detached: true, stdio: ['ignore', log, log] },
  );
  writeFileSync(pidFile, String(child.pid));
  let exited = false;
  child.on('exit', () => {
    exited = true;
  });
  child.unref();

  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const text = existsSync(logFile) ? stripAnsi(readFileSync(logFile, 'utf8')) : '';
    if (/Convex functions ready/.test(text)) break;
    if (exited || /^×|✖/m.test(text)) {
      await stop();
      throw new Error(`The local Convex backend did not start:\n${tailLog()}`);
    }
    await sleep(500);
  }
  if (!/Convex functions ready/.test(stripAnsi(readFileSync(logFile, 'utf8')))) {
    await stop();
    throw new Error(`The local Convex backend was not ready in time:\n${tailLog()}`);
  }

  const config = readConfig();
  return {
    url: `http://127.0.0.1:${config.ports.cloud}`,
    siteUrl: `http://127.0.0.1:${config.ports.site}`,
    adminKey: config.adminKey,
    fakeR2: !hasRealR2(),
  };
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  if (command === 'stop') {
    await stop();
    return 0;
  }
  if (command === 'start') {
    const backend = await start();
    const githubEnv = rest.includes('--github-env') ? process.env.GITHUB_ENV : undefined;
    if (githubEnv) {
      console.log(`::add-mask::${backend.adminKey}`);
      appendFileSync(
        githubEnv,
        `LOCAL_CONVEX_URL=${backend.url}\nLOCAL_CONVEX_SITE_URL=${backend.siteUrl}\nLOCAL_CONVEX_ADMIN_KEY=${backend.adminKey}\nLOCAL_CONVEX_R2_FAKE=${backend.fakeR2 ? 1 : 0}\n`,
      );
      console.log(`Local Convex backend is running at ${backend.url}`);
    } else {
      console.log(`LOCAL_CONVEX_URL=${backend.url}`);
      console.log(`LOCAL_CONVEX_SITE_URL=${backend.siteUrl}`);
      console.log(`LOCAL_CONVEX_ADMIN_KEY=${backend.adminKey}`);
      console.log(`LOCAL_CONVEX_R2_FAKE=${backend.fakeR2 ? 1 : 0}`);
    }
    return 0;
  }
  if (command === 'run') {
    const separator = rest.indexOf('--');
    const argv = separator >= 0 ? rest.slice(separator + 1) : rest;
    if (argv.length === 0) throw new Error('Usage: local-backend.mjs run -- <command...>');
    const backend = await start();
    try {
      const result = spawnSync(argv[0], argv.slice(1), {
        stdio: 'inherit',
        shell: process.platform === 'win32',
        env: {
          ...process.env,
          VITE_CONVEX_URL: backend.url,
          VITE_CONVEX_SITE_URL: backend.siteUrl,
          CONVEX_DEPLOY_KEY: backend.adminKey,
          E2E_R2_FAKE: backend.fakeR2 ? '1' : '0',
        },
      });
      return result.status ?? 1;
    } finally {
      await stop();
    }
  }
  console.error('Usage: local-backend.mjs start [--github-env] | stop | run -- <command...>');
  return 2;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
