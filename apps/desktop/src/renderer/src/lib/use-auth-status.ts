import { useEffect, useState } from 'react';
import type { AuthStatus } from '@videdoo/shared/desktop-bridge';
import { bridge } from './bridge';

/** Whether a session is saved, and whether a browser sign-in is waiting. Null until known. */
export function useAuthStatus(): { known: boolean } & AuthStatus {
  const [status, setStatus] = useState<AuthStatus | null>(null);
  useEffect(() => {
    let cancelled = false;
    void bridge.auth.status().then((value) => {
      if (!cancelled) setStatus((current) => current ?? value);
    });
    const off = bridge.auth.onChange((value) => setStatus(value));
    return () => {
      cancelled = true;
      off();
    };
  }, []);
  return {
    known: status !== null,
    signedIn: status?.signedIn ?? false,
    pending: status?.pending ?? false,
  };
}
