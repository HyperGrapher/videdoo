import { E2E_USERS, type E2eUserKey } from './support/clerk-users';
import { authTest as setup, saveSignedInState } from './support/fixtures';

// Signs each test user in once; the specs load the saved state instead of signing in every time.
for (const key of Object.keys(E2E_USERS) as E2eUserKey[]) {
  setup(`sign in ${key}`, async ({ page }) => {
    await saveSignedInState(page, key);
  });
}
