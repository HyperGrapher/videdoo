import type { DesktopBridge } from '@videdoo/shared/desktop-bridge';

/**
 * Stand-in for `window.desktopBridge` so the studio runs in a plain browser tab and in tests (plan/01).
 * The real bridge is created by the Electron preload script.
 */
export function createMockBridge(overrides: Partial<DesktopBridge> = {}): DesktopBridge {
  return {
    version: async () => ({ version: '0.0.0-mock', platform: 'browser' }),
    ...overrides,
  };
}
