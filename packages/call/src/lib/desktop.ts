import type { DesktopBridge } from '@videdoo/shared/desktop-bridge';

/**
 * The desktop app's bridge (`window.desktopBridge`, put there by its preload script), or nothing
 * in a browser. The studio records only where there is one (plan/06, plan/07).
 */
export function desktopBridge(): DesktopBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as Window & { desktopBridge?: DesktopBridge }).desktopBridge;
}
