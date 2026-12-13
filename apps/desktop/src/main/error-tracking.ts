import * as Sentry from '@sentry/electron/main';
import { ERROR_REPORT_DATA_COLLECTION, hasErrorTracking, scrubErrorEvent } from '@videdoo/shared';

export interface ErrorTrackingOptions {
  dsn: string | undefined;
  environment: string;
  release: string;
}

/**
 * Reports errors of the main process (uploader, recording files, updates) to Sentry, without any
 * personal data (see `scrubErrorEvent`). Off unless a DSN was set at build time. Must run before
 * the app is ready. Returns whether reporting is on.
 */
export function initErrorTracking({ dsn, environment, release }: ErrorTrackingOptions): boolean {
  if (!hasErrorTracking(dsn)) return false;
  Sentry.init({
    dsn,
    environment,
    release,
    dataCollection: { ...ERROR_REPORT_DATA_COLLECTION, httpBodies: [] },
    // Errors only: no traces.
    tracesSampleRate: 0,
    beforeSend: (event) => scrubErrorEvent(event),
  });
  return true;
}

/** For errors the app catches and still wants to know about (a failed upload after retries). */
export function reportError(error: unknown): void {
  Sentry.captureException(error);
}
