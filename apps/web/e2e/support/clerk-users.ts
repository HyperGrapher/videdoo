import { ConvexHttpClient } from 'convex/browser';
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
  student: { email: 'delivered+e2e-student+clerk_test@resend.dev', first: 'Ela', last: 'Student' },
  admin: { email: 'delivered+e2e-admin+clerk_test@resend.dev', first: 'Ada', last: 'Admin' },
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

const QUERIES = new Set(['ledger:verify', 'devTools:lessonInfo', 'devTools:recordingInfo']);

let client: ConvexHttpClient | undefined;

/**
 * Runs an internal Convex function with the deploy key as admin (see convex/devTools.ts). One
 * HTTP client for the whole run: starting the Convex CLI for every call took seconds each.
 * Returns what the function returned.
 */
export async function convexRun(fn: string, args: Record<string, unknown>): Promise<unknown> {
  if (!client) {
    client = new ConvexHttpClient(requireEnv('VITE_CONVEX_URL'), { logger: false });
    // Not in the public types, but how `convex run` itself calls internal functions.
    (client as unknown as { setAdminAuth(key: string): void }).setAdminAuth(
      requireEnv('CONVEX_DEPLOY_KEY'),
    );
  }
  // Function names are plain strings here: the e2e tests do not import the generated API.
  const name = fn as never;
  return QUERIES.has(fn)
    ? await client.query(name, args as never)
    : await client.mutation(name, args as never);
}
