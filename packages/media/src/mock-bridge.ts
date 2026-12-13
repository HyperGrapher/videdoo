import {
  DEFAULT_DESKTOP_SETTINGS,
  type AuthStatus,
  type DesktopBridge,
  type DesktopSettings,
  type UpdateStatus,
} from '@videdoo/shared/desktop-bridge';

type Listener<T> = (value: T) => void;

function emitter<T>() {
  const listeners = new Set<Listener<T>>();
  return {
    on(callback: Listener<T>) {
      listeners.add(callback);
      return () => {
        listeners.delete(callback);
      };
    },
    emit(value: T) {
      for (const callback of listeners) callback(value);
    },
  };
}

/**
 * Stand-in for `window.desktopBridge` so the desktop screens run in a plain browser tab and in
 * tests (plan/01). The real bridge is created by the Electron preload script. This one is in
 * memory: signing in always works, there are no screens to share, and nothing reaches the system.
 */
export function createMockBridge(overrides: Partial<DesktopBridge> = {}): DesktopBridge {
  let status: AuthStatus = { signedIn: false, pending: false };
  let settings: DesktopSettings = { ...DEFAULT_DESKTOP_SETTINGS };
  let update: UpdateStatus = { state: 'idle' };
  const authChanged = emitter<AuthStatus>();
  const updateChanged = emitter<UpdateStatus>();
  const lessonOpened = emitter<string>();
  void lessonOpened;

  const setStatus = (next: AuthStatus) => {
    status = next;
    authChanged.emit(status);
  };

  return {
    version: async () => ({ version: '0.0.0-mock', platform: 'browser' }),
    auth: {
      status: async () => status,
      signIn: async () => setStatus({ signedIn: true, pending: false }),
      getToken: async () =>
        status.signedIn ? { token: 'mock-token', expiresAt: Date.now() + 10 * 60_000 } : null,
      signOut: async () => setStatus({ signedIn: false, pending: false }),
      onChange: authChanged.on,
    },
    screens: { list: async () => [], choose: async () => undefined },
    lessons: {
      setUpcoming: () => undefined,
      setActive: () => undefined,
      onOpen: lessonOpened.on,
    },
    settings: {
      get: async () => settings,
      set: async (patch) => {
        settings = { ...settings, ...patch };
        return settings;
      },
    },
    updates: {
      status: async () => update,
      onChange: updateChanged.on,
      install: async () => {
        update = { state: 'idle' };
        updateChanged.emit(update);
      },
    },
    techCheck: { uploadProbe: async () => ({ ok: true, seconds: 1 }) },
    openExternal: async () => undefined,
    ...overrides,
  };
}
