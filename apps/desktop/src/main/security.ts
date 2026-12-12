import type { Session } from 'electron';

/** True when `url` is a page of our own app: the dev server origin or the packaged renderer file. */
export function isAppUrl(
  url: string,
  { devServerUrl, rendererFileUrl }: { devServerUrl?: string; rendererFileUrl: string },
): boolean {
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return false;
  }
  if (devServerUrl) {
    try {
      if (target.origin === new URL(devServerUrl).origin) return true;
    } catch {
      // ignore a malformed dev server URL and fall through to the file check
    }
  }
  const file = new URL(rendererFileUrl);
  return target.protocol === 'file:' && target.pathname === file.pathname;
}

/** Only plain https links may be handed to the operating system's browser. */
export function isSafeExternalUrl(url: string): boolean {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

interface NavigationEvent {
  preventDefault(): void;
}

/** The few `webContents` members the guards use (so they can be tested without Electron). */
export interface GuardedContents {
  on(
    event: 'will-navigate' | 'will-redirect',
    listener: (event: NavigationEvent, url: string) => void,
  ): unknown;
}

/**
 * Blocks every navigation and every server redirect away from our own page. `will-redirect`
 * matters because a redirect does not fire `will-navigate`.
 */
export function guardNavigation(
  contents: GuardedContents,
  urls: { devServerUrl?: string; rendererFileUrl: string },
): void {
  const guard = (event: NavigationEvent, url: string) => {
    if (!isAppUrl(url, urls)) event.preventDefault();
  };
  contents.on('will-navigate', guard);
  contents.on('will-redirect', guard);
}

type PermissionSession = Pick<Session, 'setPermissionRequestHandler' | 'setPermissionCheckHandler'>;

/**
 * Denies every permission, both when the page asks (`setPermissionRequestHandler`) and when it
 * only checks (`setPermissionCheckHandler`, for example `navigator.permissions.query`), until a
 * milestone needs one (camera and microphone come with the studio).
 */
export function denyAllPermissions(session: PermissionSession): void {
  session.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  session.setPermissionCheckHandler(() => false);
}
