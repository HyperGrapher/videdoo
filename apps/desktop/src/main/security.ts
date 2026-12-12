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
