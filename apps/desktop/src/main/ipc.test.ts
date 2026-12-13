import { describe, expect, it, vi } from 'vitest';
import { IPC } from '@videdoo/shared/desktop-bridge';
import { registerIpc, type IpcEventLike, type IpcMainLike, type IpcServices } from './ipc';

const OURS = 'file:///app/index.html';
const trusted = (url: string) => url === OURS;

function setup() {
  const handlers = new Map<string, (event: IpcEventLike, ...args: unknown[]) => unknown>();
  const listeners = new Map<string, (event: IpcEventLike, ...args: unknown[]) => void>();
  const ipc: IpcMainLike = {
    handle: (channel, listener) => handlers.set(channel, listener),
    on: (channel, listener) => listeners.set(channel, listener),
  };
  const services = {
    version: vi.fn(() => ({ version: '1.2.3', platform: 'win32' })),
    auth: {
      status: vi.fn(() => ({ signedIn: false, pending: false })),
      signIn: vi.fn(async () => {}),
      getToken: vi.fn(async () => null),
      signOut: vi.fn(async () => {}),
    },
    screens: { list: vi.fn(async () => []), choose: vi.fn() },
    lessons: { setUpcoming: vi.fn(), setActive: vi.fn() },
    settings: {
      get: vi.fn(() => ({ startAtLogin: true, lessonReminders: true })),
      set: vi.fn(async (patch) => ({ startAtLogin: true, lessonReminders: true, ...patch })),
    },
    updates: { status: vi.fn(() => ({ state: 'idle' as const })), install: vi.fn() },
    techCheck: { uploadProbe: vi.fn(async () => ({ ok: true, seconds: 1 })) },
    openExternal: vi.fn(() => true),
  } satisfies IpcServices;
  registerIpc(ipc, services, trusted);
  const ours: IpcEventLike = { senderFrame: { url: OURS } };
  const call = (channel: string, ...args: unknown[]) => handlers.get(channel)!(ours, ...args);
  return { handlers, listeners, services, ours, call };
}

describe('registerIpc', () => {
  it('answers the version, status and settings calls from our page', async () => {
    const { call } = setup();
    expect(call(IPC.version)).toEqual({ version: '1.2.3', platform: 'win32' });
    expect(call(IPC.authStatus)).toEqual({ signedIn: false, pending: false });
    expect(await call(IPC.authToken)).toBeNull();
    expect(call(IPC.settingsGet)).toEqual({ startAtLogin: true, lessonReminders: true });
  });

  it('refuses every call from another page, another frame or no frame', () => {
    const { handlers, listeners, services } = setup();
    for (const [channel, handler] of handlers) {
      expect(() => handler({ senderFrame: { url: 'https://evil.example/' } })).toThrow(
        'untrusted sender',
      );
      expect(() => handler({ senderFrame: null }), channel).toThrow('untrusted sender');
    }
    listeners.get(IPC.lessonActive)!({ senderFrame: { url: 'https://evil.example/' } }, true);
    listeners.get(IPC.lessonsUpcoming)!({ senderFrame: null }, []);
    expect(services.lessons.setActive).not.toHaveBeenCalled();
    expect(services.lessons.setUpcoming).not.toHaveBeenCalled();
    expect(services.auth.signIn).not.toHaveBeenCalled();
  });

  it('validates the screen choice', () => {
    const { call, services } = setup();
    call(IPC.screensChoose, { id: 'screen:1:0', systemAudio: true });
    expect(services.screens.choose).toHaveBeenCalledWith({ id: 'screen:1:0', systemAudio: true });
    call(IPC.screensChoose, null);
    expect(services.screens.choose).toHaveBeenLastCalledWith(null);
    expect(() => call(IPC.screensChoose, { id: '', systemAudio: 'yes' })).toThrow();
    expect(() => call(IPC.screensChoose, 'screen:1:0')).toThrow();
  });

  it('accepts only known settings keys', async () => {
    const { call, services } = setup();
    await call(IPC.settingsSet, { lessonReminders: false });
    expect(services.settings.set).toHaveBeenCalledWith({ lessonReminders: false });
    expect(() => call(IPC.settingsSet, { startAtLogin: 'yes' })).toThrow();
    expect(() => call(IPC.settingsSet, { extra: true })).toThrow();
    expect(services.settings.set).toHaveBeenCalledTimes(1);
  });

  it('opens a link only when the service allows it', () => {
    const { call, services } = setup();
    call(IPC.openExternal, 'https://videdoo.example/app');
    expect(services.openExternal).toHaveBeenCalledWith('https://videdoo.example/app');
    services.openExternal.mockReturnValueOnce(false);
    expect(() => call(IPC.openExternal, 'file:///C:/x')).toThrow('link not allowed');
    expect(() => call(IPC.openExternal, 42)).toThrow('link not allowed');
  });

  it('validates the upload probe request before the main process sends anything', async () => {
    const { call, services } = setup();
    const request = { url: 'https://a.r2.cloudflarestorage.com/x', headers: {}, bytes: 100 };
    expect(await call(IPC.uploadProbe, request)).toEqual({ ok: true, seconds: 1 });
    expect(services.techCheck.uploadProbe).toHaveBeenCalledWith(request);
    expect(() => call(IPC.uploadProbe, { ...request, bytes: 1e9 })).toThrow();
    expect(() => call(IPC.uploadProbe, { ...request, url: 'not a url' })).toThrow();
    expect(services.techCheck.uploadProbe).toHaveBeenCalledTimes(1);
  });

  it('takes the lesson list and the active flag as fire-and-forget messages', () => {
    const { listeners, services, ours } = setup();
    const lesson = { lessonId: 'a', studentName: 'Ada', startsAt: 1, endsAt: 2 };
    listeners.get(IPC.lessonsUpcoming)!(ours, [lesson]);
    expect(services.lessons.setUpcoming).toHaveBeenCalledWith([lesson]);
    listeners.get(IPC.lessonsUpcoming)!(ours, [{ lessonId: 1 }]);
    expect(services.lessons.setUpcoming).toHaveBeenCalledTimes(1);
    listeners.get(IPC.lessonActive)!(ours, true);
    expect(services.lessons.setActive).toHaveBeenCalledWith(true);
    listeners.get(IPC.lessonActive)!(ours, 'true');
    expect(services.lessons.setActive).toHaveBeenCalledTimes(1);
  });
});
