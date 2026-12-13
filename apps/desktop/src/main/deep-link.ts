/** The custom protocol the desktop app registers with the operating system. */
export const DESKTOP_PROTOCOL = 'videdoo';

export type DeepLink =
  /** `videdoo://auth?code=…&state=…`: the web sign-in page hands the one-time code back. */
  | { type: 'auth'; code: string; state: string }
  /** `videdoo://lesson/<id>`: open that lesson's studio (reminders and the web app link to it). */
  | { type: 'lesson'; lessonId: string }
  /** `videdoo://tech-check`: the website's application page opens the app for the tech check. */
  | { type: 'tech-check' };

const CODE = /^[A-Za-z0-9_-]{16,200}$/;
const STATE = /^[A-Za-z0-9_-]{16,128}$/;
const LESSON_ID = /^[A-Za-z0-9]{10,64}$/;

/**
 * Reads a `videdoo://` link. Anything else, and any link whose parts do not look right, is null:
 * the operating system hands the app whatever another program or web page asked it to open.
 */
export function parseDeepLink(raw: string): DeepLink | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== `${DESKTOP_PROTOCOL}:`) return null;
  // `videdoo://auth?…` has the host `auth`; some platforms add a trailing slash.
  const target = url.hostname;
  if (target === 'auth') {
    const code = url.searchParams.get('code') ?? '';
    const state = url.searchParams.get('state') ?? '';
    return CODE.test(code) && STATE.test(state) ? { type: 'auth', code, state } : null;
  }
  if (target === 'lesson') {
    const lessonId = url.pathname.replace(/^\/+|\/+$/g, '');
    return LESSON_ID.test(lessonId) ? { type: 'lesson', lessonId } : null;
  }
  if (target === 'tech-check') return { type: 'tech-check' };
  return null;
}

/** The first `videdoo://` argument of a command line (a second launch on Windows passes it there). */
export function findDeepLinkArg(argv: readonly string[]): string | null {
  return argv.find((arg) => arg.startsWith(`${DESKTOP_PROTOCOL}://`)) ?? null;
}

/** The link the sign-in page opens in the system browser. */
export function signInPageUrl(webOrigin: string, challenge: string, state: string): string {
  const url = new URL('/desktop/sign-in', webOrigin);
  url.searchParams.set('challenge', challenge);
  url.searchParams.set('state', state);
  return url.toString();
}
