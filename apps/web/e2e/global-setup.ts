import { clerkSetup } from '@clerk/testing/playwright';
import {
  E2E_USERS,
  convexRun,
  createClerkUser,
  deleteClerkUserByEmail,
  type E2eUserKey,
} from './support/clerk-users';
import { hasAuthEnv, loadRootEnv, requireEnv } from './support/env';

export default async function globalSetup() {
  loadRootEnv();
  if (!hasAuthEnv()) {
    console.warn('e2e: Clerk or Convex keys are missing, signed-in tests will be skipped.');
    return;
  }
  await clerkSetup({ publishableKey: requireEnv('VITE_CLERK_PUBLISHABLE_KEY') });

  // Start every run from fresh users, so leftovers of an aborted run cannot leak in.
  for (const key of Object.keys(E2E_USERS) as E2eUserKey[]) {
    for (const id of await deleteClerkUserByEmail(E2E_USERS[key].email)) {
      await convexRun('devTools:deleteUser', { clerkId: id });
    }
    process.env[`E2E_${key.toUpperCase()}_ID`] = await createClerkUser(key);
  }
}
