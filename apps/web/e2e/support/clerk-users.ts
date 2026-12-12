import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { requireEnv } from './env';

const API = 'https://api.clerk.com/v1';

async function clerkApi(path: string, init: RequestInit = {}) {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${requireEnv('CLERK_SECRET_KEY')}`,
      'Content-Type': 'application/json',
      ...init.headers,
    },
  });
  if (!response.ok && response.status !== 404) {
    throw new Error(`Clerk API ${init.method ?? 'GET'} ${path} failed: ${response.status}`);
  }
  return response;
}

/** Emails with `+clerk_test` are Clerk test addresses: no mail is sent and code 424242 always works. */
export const E2E_USERS = {
  student: { email: 'videdoo-e2e-student+clerk_test@example.com', first: 'Ela', last: 'Student' },
  admin: { email: 'videdoo-e2e-admin+clerk_test@example.com', first: 'Ada', last: 'Admin' },
} as const;

export type E2eUserKey = keyof typeof E2E_USERS;

export async function deleteClerkUserByEmail(email: string): Promise<string[]> {
  const found = (await (
    await clerkApi(`/users?email_address=${encodeURIComponent(email)}`)
  ).json()) as { id: string }[];
  for (const user of found) await clerkApi(`/users/${user.id}`, { method: 'DELETE' });
  return found.map((user) => user.id);
}

export async function createClerkUser(key: E2eUserKey): Promise<string> {
  const { email, first, last } = E2E_USERS[key];
  const response = await clerkApi('/users', {
    method: 'POST',
    body: JSON.stringify({
      email_address: [email],
      first_name: first,
      last_name: last,
      password: `Vd-${crypto.randomUUID()}`,
      skip_password_checks: true,
      // The sign-up page stores the 18+ checkbox here; the app reads it in users.syncMe.
      unsafe_metadata: { over18: true },
    }),
  });
  return ((await response.json()) as { id: string }).id;
}

/** Runs an internal Convex function with the deploy key (see convex/devTools.ts). */
export function convexRun(fn: string, args: Record<string, unknown>) {
  const backend = fileURLToPath(new URL('../../../../packages/backend', import.meta.url));
  const script = fileURLToPath(new URL('scripts/convex.mjs', `file://${backend}/`));
  const result = spawnSync(process.execPath, [script, 'run', fn, JSON.stringify(args)], {
    cwd: backend,
    encoding: 'utf8',
  });
  if (result.status !== 0)
    throw new Error(`convex run ${fn} failed:\n${result.stdout}${result.stderr}`);
  return result.stdout;
}
