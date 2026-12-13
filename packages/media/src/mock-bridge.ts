import {
  DEFAULT_DESKTOP_SETTINGS,
  type AuthStatus,
  type DesktopBridge,
  type DesktopSettings,
  type UpdateStatus,
  type UploadItem,
} from '@videdoo/shared/desktop-bridge';

/**
 * A recording kept in memory: what the real bridge writes to `recordings/<lessonId>/` on disk.
 * `files` holds what `finalize` produced, for tests to read.
 */
export function createMemoryRecording(): {
  api: DesktopBridge['recording'];
  parts: Map<string, Uint8Array[]>;
  files: Map<string, Uint8Array>;
} {
  const parts = new Map<string, Uint8Array[]>();
  const files = new Map<string, Uint8Array>();
  const handles = new Map<string, string>();
  let counter = 0;
  const api: DesktopBridge['recording'] = {
    open: async (lessonId) => {
      counter += 1;
      const id = `mock-${counter}`;
      handles.set(id, lessonId);
      parts.set(id, []);
      return { id, lessonId };
    },
    writeChunk: async (handle, bytes, position) => {
      const chunks = parts.get(handle.id);
      if (!chunks) throw new Error('not open');
      let size = 0;
      for (const chunk of chunks) size += chunk.byteLength;
      if (position !== size) throw new Error(`write at ${position}, expected ${size}`);
      chunks.push(bytes.slice());
    },
    finalize: async (handle) => {
      const chunks = parts.get(handle.id) ?? [];
      const size = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
      const whole = new Uint8Array(size);
      let at = 0;
      for (const chunk of chunks) {
        whole.set(chunk, at);
        at += chunk.byteLength;
      }
      const { BufferSource, BufferTarget } = await import('mediabunny');
      const { joinToFastStart } = await import('./remux');
      const target = new BufferTarget();
      const result = await joinToFastStart([new BufferSource(whole)], target);
      const file = new Uint8Array(target.buffer!);
      files.set(handle.lessonId, file);
      return {
        path: `memory://${handle.lessonId}/lesson.mp4`,
        bytes: file.byteLength,
        durationSec: result.durationSec,
      };
    },
    diskSpace: async () => ({ freeBytes: 50_000_000_000 }),
  };
  return { api, parts, files };
}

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
  const uploadsChanged = emitter<UploadItem[]>();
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
    recording: createMemoryRecording().api,
    uploads: { list: async () => [], onProgress: uploadsChanged.on },
    openExternal: async () => undefined,
    ...overrides,
  };
}
