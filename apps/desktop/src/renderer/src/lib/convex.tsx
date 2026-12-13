import { ConvexProviderWithAuth, ConvexReactClient } from 'convex/react';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { bridge } from './bridge';
import { useAuthStatus } from './use-auth-status';

/** Convex asks for a token when it connects and again before the last one runs out. */
async function fetchToken(): Promise<string | null> {
  try {
    return (await bridge.auth.getToken())?.token ?? null;
  } catch {
    // No network right now: Convex retries.
    return null;
  }
}

/** Tells the Convex client whether a session exists and where to get a token. */
function useDesktopAuth() {
  const { known, signedIn } = useAuthStatus();
  const fetchAccessToken = useCallback(
    async (_options: { forceRefreshToken: boolean }) => await fetchToken(),
    [],
  );
  return useMemo(
    () => ({ isLoading: !known, isAuthenticated: signedIn, fetchAccessToken }),
    [known, signedIn, fetchAccessToken],
  );
}

/**
 * The Convex client of the app. The token comes from the main process (convex/desktopAuth.ts);
 * the session itself never reaches this page.
 */
export function DesktopConvexProvider({ url, children }: { url: string; children: ReactNode }) {
  // One client for the life of the window. It is not closed in an effect cleanup: React's
  // StrictMode (development) runs cleanup and setup again on the same object, and a closed
  // client throws on every later use, which unmounted the whole app (blank window).
  const [client] = useState(() => new ConvexReactClient(url));
  return (
    <ConvexProviderWithAuth client={client} useAuth={useDesktopAuth}>
      {children}
    </ConvexProviderWithAuth>
  );
}
