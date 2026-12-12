import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Loads the monorepo-root .env.local (if any) so tests see the same variables as `pnpm dev`. */
export function loadRootEnv() {
  const file = fileURLToPath(new URL('../../../../.env.local', import.meta.url));
  if (existsSync(file)) process.loadEnvFile(file);
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set (see .env.example)`);
  return value;
}

/** True when the signed-in tests can run: they need Clerk keys and a Convex deploy key. */
export function hasAuthEnv(): boolean {
  return Boolean(
    process.env['VITE_CLERK_PUBLISHABLE_KEY'] &&
    process.env['CLERK_SECRET_KEY'] &&
    process.env['CONVEX_DEPLOY_KEY'],
  );
}
