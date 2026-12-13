import * as Sentry from '@sentry/react';
import { ERROR_REPORT_DATA_COLLECTION, hasErrorTracking, scrubErrorEvent } from '@videdoo/shared';

let started = false;

/**
 * Starts error reporting (Sentry) when a DSN was set at build time, without personal data (see
 * `scrubErrorEvent`): errors only, no traces, no session replay. Safe to call more than once and
 * on the server, where it does nothing.
 */
export function initErrorTracking(): void {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (started || typeof window === 'undefined' || !hasErrorTracking(dsn)) return;
  started = true;
  Sentry.init({
    dsn,
    environment:
      import.meta.env.VITE_APP_ENV ?? (import.meta.env.DEV ? 'development' : 'production'),
    dataCollection: { ...ERROR_REPORT_DATA_COLLECTION, httpBodies: [] },
    tracesSampleRate: 0,
    beforeSend: (event) => scrubErrorEvent(event),
  });
}

/** For errors a component catches and still wants to know about. A no-op when reporting is off. */
export function reportError(error: unknown): void {
  if (started) Sentry.captureException(error);
}
