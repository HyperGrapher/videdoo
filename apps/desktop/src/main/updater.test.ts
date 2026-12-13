import { describe, expect, it, vi } from 'vitest';
import { UpdateService, type UpdaterLike } from './updater';

function fakeUpdater() {
  const handlers = new Map<string, (arg?: never) => void>();
  const updater = {
    autoDownload: false,
    autoInstallOnAppQuit: false,
    checkForUpdates: vi.fn(async () => undefined),
    quitAndInstall: vi.fn(),
    on: vi.fn((event: string, listener: (arg?: never) => void) => {
      handlers.set(event, listener);
      return updater;
    }),
  } as unknown as UpdaterLike;
  return { updater, emit: (event: string, arg?: unknown) => handlers.get(event)?.(arg as never) };
}

function setup(options: { enabled?: boolean; inLesson?: boolean; uploading?: boolean } = {}) {
  const fake = fakeUpdater();
  const timers: (() => void)[] = [];
  const service = new UpdateService({
    updater: fake.updater,
    enabled: options.enabled ?? true,
    inLesson: () => options.inLesson ?? false,
    uploading: () => options.uploading ?? false,
    setTimer: (callback) => void timers.push(callback),
  });
  return { ...fake, service, timers };
}

describe('UpdateService', () => {
  it('downloads quietly and installs when the app quits', () => {
    const { updater } = setup();
    expect(updater.autoDownload).toBe(true);
    expect(updater.autoInstallOnAppQuit).toBe(true);
  });

  it('follows the updater through checking, downloading and ready', () => {
    const { service, emit } = setup();
    const seen: string[] = [];
    service.onChange((s) => seen.push(s.state));
    emit('checking-for-update');
    emit('update-available', { version: '1.2.0' });
    emit('download-progress', { percent: 41.6 });
    expect(service.status).toEqual({ state: 'downloading', version: '1.2.0', percent: 42 });
    emit('update-downloaded', { version: '1.2.0' });
    expect(service.status).toEqual({ state: 'ready', version: '1.2.0' });
    expect(seen).toEqual(['checking', 'downloading', 'downloading', 'ready']);
  });

  it('reports errors and not-available', () => {
    const { service, emit } = setup();
    emit('error', new Error('offline'));
    expect(service.status).toEqual({ state: 'error', message: 'offline' });
    emit('update-not-available');
    expect(service.status).toEqual({ state: 'idle' });
  });

  it('checks at start and again on the timer, only when enabled', () => {
    const on = setup();
    on.service.start();
    expect(on.updater.checkForUpdates).toHaveBeenCalledTimes(1);
    on.timers[0]!();
    expect(on.updater.checkForUpdates).toHaveBeenCalledTimes(2);

    const off = setup({ enabled: false });
    off.service.start();
    expect(off.updater.checkForUpdates).not.toHaveBeenCalled();
    expect(off.timers).toHaveLength(0);
  });

  it('turns a failed check into an error status', async () => {
    const { service, updater } = setup();
    vi.mocked(updater.checkForUpdates).mockRejectedValueOnce(new Error('no feed'));
    await service.check();
    expect(service.status).toEqual({ state: 'error', message: 'no feed' });
  });

  it('installs only a downloaded update, and never during a lesson or an upload', () => {
    const none = setup();
    expect(none.service.install()).toBe(false);

    const ready = setup();
    ready.emit('update-downloaded', { version: '2.0.0' });
    expect(ready.service.install()).toBe(true);
    expect(ready.updater.quitAndInstall).toHaveBeenCalledTimes(1);

    const lesson = setup({ inLesson: true });
    lesson.emit('update-downloaded', { version: '2.0.0' });
    expect(lesson.service.install()).toBe(false);

    const upload = setup({ uploading: true });
    upload.emit('update-downloaded', { version: '2.0.0' });
    expect(upload.service.install()).toBe(false);
    expect(upload.updater.quitAndInstall).not.toHaveBeenCalled();
  });
});
