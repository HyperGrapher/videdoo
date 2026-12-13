import type { UpdateStatus } from '@videdoo/shared/desktop-bridge';

/** The part of electron-updater's `autoUpdater` that the service uses. */
export interface UpdaterLike {
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
  checkForUpdates(): Promise<unknown>;
  quitAndInstall(): void;
  on(event: 'checking-for-update' | 'update-not-available', listener: () => void): unknown;
  on(event: 'update-available', listener: (info: { version: string }) => void): unknown;
  on(event: 'download-progress', listener: (progress: { percent: number }) => void): unknown;
  on(event: 'update-downloaded', listener: (info: { version: string }) => void): unknown;
  on(event: 'error', listener: (error: Error) => void): unknown;
}

export interface UpdateServiceDeps {
  updater: UpdaterLike;
  /** False in development and in unpackaged builds: there is nothing to update. */
  enabled: boolean;
  /** A lesson is live: never install now (plan/06 "Updates and packaging"). */
  inLesson(): boolean;
  /** An upload is running (M11); installing would pause it. */
  uploading?(): boolean;
  checkEveryMs?: number;
  setTimer?: (callback: () => void, ms: number) => unknown;
}

/**
 * Updates from the release feed (electron-updater, `latest.yml`). Downloads quietly and installs
 * when the app quits; the teacher can also choose to restart now, but never during a lesson or
 * while an upload runs.
 */
export class UpdateService {
  private current: UpdateStatus = { state: 'idle' };
  private listeners = new Set<(status: UpdateStatus) => void>();

  constructor(private readonly deps: UpdateServiceDeps) {
    const { updater } = deps;
    updater.autoDownload = true;
    // Installs on the next quit, which the lifecycle already guards during a lesson.
    updater.autoInstallOnAppQuit = true;
    updater.on('checking-for-update', () => this.set({ state: 'checking' }));
    updater.on('update-not-available', () => this.set({ state: 'idle' }));
    updater.on('update-available', (info) =>
      this.set({ state: 'downloading', version: info.version, percent: 0 }),
    );
    updater.on('download-progress', (progress) => {
      if (this.current.state === 'downloading') {
        this.set({ ...this.current, percent: Math.round(progress.percent) });
      }
    });
    updater.on('update-downloaded', (info) => this.set({ state: 'ready', version: info.version }));
    updater.on('error', (error) => this.set({ state: 'error', message: error.message }));
  }

  get status(): UpdateStatus {
    return this.current;
  }

  onChange(listener: (status: UpdateStatus) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Checks now and then every few hours. Does nothing when updates are off. */
  start(): void {
    if (!this.deps.enabled) return;
    void this.check();
    const set = this.deps.setTimer ?? ((callback, ms) => setInterval(callback, ms));
    set(() => void this.check(), this.deps.checkEveryMs ?? 4 * 60 * 60 * 1000);
  }

  async check(): Promise<void> {
    if (!this.deps.enabled) return;
    try {
      await this.deps.updater.checkForUpdates();
    } catch (error) {
      this.set({ state: 'error', message: error instanceof Error ? error.message : 'failed' });
    }
  }

  /** Restarts into the downloaded update. False when none is ready or this is the wrong moment. */
  install(): boolean {
    if (this.current.state !== 'ready') return false;
    if (this.deps.inLesson() || this.deps.uploading?.()) return false;
    this.deps.updater.quitAndInstall();
    return true;
  }

  private set(status: UpdateStatus): void {
    this.current = status;
    for (const listener of this.listeners) listener(status);
  }
}
