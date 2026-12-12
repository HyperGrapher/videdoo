import {
  E2E_USERS,
  convexRun,
  deleteClerkUserByEmail,
  type E2eUserKey,
} from './support/clerk-users';
import { hasAuthEnv, loadRootEnv } from './support/env';

export default async function globalTeardown() {
  loadRootEnv();
  if (!hasAuthEnv()) return;
  for (const key of Object.keys(E2E_USERS) as E2eUserKey[]) {
    for (const id of await deleteClerkUserByEmail(E2E_USERS[key].email)) {
      await convexRun('devTools:deleteUser', { clerkId: id });
    }
  }
}
