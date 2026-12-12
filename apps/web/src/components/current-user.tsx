import { useUser } from '@clerk/tanstack-react-start';
import { api } from '@videdoo/backend/api';
import { useConvexAuth, useMutation, useQuery } from 'convex/react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { isLanguage } from '~/lib/language';
import { i18n } from '~/lib/i18n';

type PublicUser = NonNullable<ReturnType<typeof useQuery<typeof api.users.me>>>;

export type CurrentUserState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  /** Signed in with Clerk, account is being created or loaded. */
  | { status: 'syncing' }
  /** Signed in without the 18+ confirmation (for example via a social sign-in). */
  | { status: 'needs-adult-confirmation'; confirmAdult: () => Promise<void> }
  | { status: 'error' }
  | { status: 'ready'; user: PublicUser };

const CurrentUserContext = createContext<CurrentUserState>({ status: 'error' });

/**
 * Single place that turns "signed in with Clerk" into "a videdoo account": reads `users.me`,
 * and calls `users.syncMe` once when the account does not exist yet.
 */
export function CurrentUserProvider({ children }: { children: React.ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const { user: clerkUser } = useUser();
  const me = useQuery(api.users.me, isAuthenticated ? {} : 'skip');
  const syncMe = useMutation(api.users.syncMe);
  const attempted = useRef<string | null>(null);
  const [failed, setFailed] = useState(false);

  const sync = useCallback(
    async (confirmed18: boolean) => {
      await syncMe({
        uiLanguage: isLanguage(i18n.language) ? i18n.language : 'en',
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        confirmed18,
      });
    },
    [syncMe],
  );

  const clerkId = clerkUser?.id ?? null;
  // Clerk keeps the sign-up checkbox in the user's unsafe metadata (see the sign-up page).
  const confirmedAtSignUp = clerkUser?.unsafeMetadata?.['over18'] === true;

  useEffect(() => {
    if (!isAuthenticated || me !== null || !clerkId || !confirmedAtSignUp) return;
    if (attempted.current === clerkId) return;
    attempted.current = clerkId;
    sync(true).catch(() => setFailed(true));
  }, [isAuthenticated, me, clerkId, confirmedAtSignUp, sync]);

  const state = useMemo<CurrentUserState>(() => {
    if (isLoading) return { status: 'loading' };
    if (!isAuthenticated) return { status: 'signed-out' };
    if (me) return { status: 'ready', user: me };
    if (me === undefined) return { status: 'syncing' };
    if (failed) return { status: 'error' };
    if (!confirmedAtSignUp && clerkUser) {
      return { status: 'needs-adult-confirmation', confirmAdult: () => sync(true) };
    }
    return { status: 'syncing' };
  }, [isLoading, isAuthenticated, me, failed, confirmedAtSignUp, clerkUser, sync]);

  return <CurrentUserContext.Provider value={state}>{children}</CurrentUserContext.Provider>;
}

export function useCurrentUser(): CurrentUserState {
  return useContext(CurrentUserContext);
}
