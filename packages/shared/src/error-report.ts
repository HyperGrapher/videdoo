/**
 * What may leave the app in an error report. The reports go to a third party (Sentry), so they
 * carry no one's name, e-mail, message text or secret link: only what a developer needs to find
 * the bug (the error, the stack, the route shape and the app version). Pure functions, so the web
 * app, the desktop renderer and the desktop main process share the same rules.
 */

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** A path segment that looks like an id or a token: Convex ids, calendar feed tokens, JWTs. */
const TOKEN_SEGMENT = /^[A-Za-z0-9_-]{20,}(?:\.\w{1,5})?$/;

/** A URL without its query, fragment and credentials, with id-like path segments replaced. */
export function scrubUrl(url: string): string {
  // Not `new URL`: this package has no DOM or Node types, and custom schemes (videdoo://) are fine.
  const match = /^([a-z][a-z0-9+.-]*:\/\/)?(?:[^/@?#]*@)?([^/?#]*)([^?#]*)/i.exec(url);
  if (!match) return '';
  const path = (match[3] ?? '')
    .split('/')
    .map((segment) => (TOKEN_SEGMENT.test(segment) ? ':id' : segment))
    .join('/');
  return `${match[1] ?? ''}${match[2] ?? ''}${path}`;
}

export function scrubText(text: string): string {
  return text.replace(EMAIL, '[email]');
}

/** The parts of a Sentry event the rules touch (the full type lives in the SDK, not in shared). */
export interface ReportableEvent {
  user?: unknown;
  request?: {
    url?: string;
    headers?: unknown;
    cookies?: unknown;
    data?: unknown;
    query_string?: unknown;
  };
  message?: string;
  exception?: { values?: { value?: string }[] };
  breadcrumbs?: { message?: string; category?: string; data?: Record<string, unknown> }[];
  extra?: unknown;
}

/** Returns the event with personal data removed. Never returns null: an error is still worth it. */
export function scrubErrorEvent<T extends ReportableEvent>(event: T): T {
  const scrubbed: T = { ...event };
  delete scrubbed.user;
  delete scrubbed.extra;
  if (scrubbed.request) {
    // Headers, cookies and bodies are dropped; only where the request went is kept.
    const { url } = scrubbed.request;
    scrubbed.request = url === undefined ? {} : { url: scrubUrl(url) };
  }
  if (scrubbed.message !== undefined) scrubbed.message = scrubText(scrubbed.message);
  if (scrubbed.exception?.values) {
    scrubbed.exception = {
      ...scrubbed.exception,
      values: scrubbed.exception.values.map((value) =>
        value.value === undefined ? value : { ...value, value: scrubText(value.value) },
      ),
    };
  }
  if (scrubbed.breadcrumbs) {
    scrubbed.breadcrumbs = scrubbed.breadcrumbs
      // What the user typed or the app logged can hold anything; keep navigation and requests.
      .filter((crumb) => crumb.category !== 'console' && !crumb.category?.startsWith('ui.input'))
      .map((crumb) => {
        const next = { ...crumb };
        if (next.message !== undefined) next.message = scrubText(next.message);
        if (next.data) {
          // Only where the user was and which request ran; everything else may hold their input.
          const kept: Record<string, unknown> = {};
          for (const key of ['url', 'from', 'to']) {
            const value = next.data[key];
            if (typeof value === 'string') kept[key] = scrubUrl(value);
          }
          next.data = kept;
        }
        return next;
      });
  }
  return scrubbed;
}

/**
 * The SDK's `dataCollection` option with everything personal switched off (its defaults collect
 * user info, cookies, headers, query strings and local variables). Same for every app.
 */
export const ERROR_REPORT_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
} as const;

/** What each app passes to `Sentry.init`: no default PII, no replay, no performance sampling. */
export interface ErrorTrackingConfig {
  dsn: string | undefined;
  environment: string;
  release: string | undefined;
}

/** True when a DSN is set and looks like one (https://<key>@<host>/<project>). */
export function hasErrorTracking(dsn: string | undefined): dsn is string {
  return typeof dsn === 'string' && /^https:\/\/[^@\s]+@[^/\s]+\/\d+$/.test(dsn);
}
