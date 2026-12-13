import {
  IPC,
  appVersionSchema,
  recordingChunkSchema,
  recordingHandleSchema,
  recordingOpenRequestSchema,
  type UploadItem,
  desktopSettingsSchema,
  screenChoiceSchema,
  upcomingLessonSchema,
  uploadProbeRequestSchema,
  type AppVersion,
  type AuthStatus,
  type AuthToken,
  type DesktopSettings,
  type DiskSpace,
  type RecordingHandle,
  type RecordingResult,
  type ScreenChoice,
  type ScreenSource,
  type UpcomingLesson,
  type UpdateStatus,
  type UploadProbeResult,
} from '@videdoo/shared/desktop-bridge';
import { z } from 'zod';

/** The event Electron passes to an IPC handler: only the frame that sent it matters here. */
export interface IpcEventLike {
  senderFrame?: { url: string } | null;
}

export interface IpcMainLike {
  handle(channel: string, listener: (event: IpcEventLike, ...args: unknown[]) => unknown): void;
  on(channel: string, listener: (event: IpcEventLike, ...args: unknown[]) => void): void;
}

/** What the handlers call; `index.ts` wires the real services in. */
export interface IpcServices {
  version(): AppVersion;
  auth: {
    status(): AuthStatus;
    signIn(): Promise<void>;
    getToken(): Promise<AuthToken | null>;
    signOut(): Promise<void>;
  };
  screens: {
    list(): Promise<ScreenSource[]>;
    choose(choice: ScreenChoice | null): void;
  };
  lessons: {
    setUpcoming(lessons: UpcomingLesson[]): void;
    setActive(active: boolean): void;
  };
  settings: {
    get(): DesktopSettings;
    set(patch: Partial<DesktopSettings>): Promise<DesktopSettings>;
  };
  updates: {
    status(): UpdateStatus;
    install(): void;
  };
  techCheck: {
    uploadProbe(request: {
      url: string;
      headers: Record<string, string>;
      bytes: number;
    }): Promise<UploadProbeResult>;
  };
  uploads: {
    list(): UploadItem[];
  };
  recording: {
    open(lessonId: string): Promise<RecordingHandle>;
    write(handle: RecordingHandle, bytes: Uint8Array, position: number): Promise<void>;
    finalize(handle: RecordingHandle): Promise<RecordingResult>;
    diskSpace(): Promise<DiskSpace>;
  };
  /** Opens an https link in the system browser. Returns false when the link is not allowed. */
  openExternal(url: string): boolean;
}

const upcomingSchema = z.array(upcomingLessonSchema).max(200);
const settingsPatchSchema = desktopSettingsSchema.partial().strict();

/**
 * Registers every channel of the desktop bridge. Each handler refuses a call that does not come
 * from our own page (a frame that navigated away, a webview, a child frame), and validates what
 * the page sends with zod before anything runs.
 */
export function registerIpc(
  ipc: IpcMainLike,
  services: IpcServices,
  isTrustedUrl: (url: string) => boolean,
): void {
  const trusted = (event: IpcEventLike): boolean =>
    event.senderFrame != null && isTrustedUrl(event.senderFrame.url);

  function handle<T>(channel: string, run: (...args: unknown[]) => T | Promise<T>): void {
    ipc.handle(channel, (event, ...args) => {
      if (!trusted(event)) throw new Error('untrusted sender');
      return run(...args);
    });
  }
  function listen(channel: string, run: (...args: unknown[]) => void): void {
    ipc.on(channel, (event, ...args) => {
      if (trusted(event)) run(...args);
    });
  }

  handle(IPC.version, () => appVersionSchema.parse(services.version()));
  handle(IPC.authStatus, () => services.auth.status());
  handle(IPC.authSignIn, () => services.auth.signIn());
  handle(IPC.authToken, () => services.auth.getToken());
  handle(IPC.authSignOut, () => services.auth.signOut());
  handle(IPC.screensList, () => services.screens.list());
  handle(IPC.screensChoose, (raw) => {
    services.screens.choose(raw == null ? null : screenChoiceSchema.parse(raw));
  });
  handle(IPC.settingsGet, () => services.settings.get());
  handle(IPC.settingsSet, (raw) => services.settings.set(settingsPatchSchema.parse(raw)));
  handle(IPC.updateStatus, () => services.updates.status());
  handle(IPC.installUpdate, () => services.updates.install());
  handle(IPC.uploadProbe, (raw) =>
    services.techCheck.uploadProbe(uploadProbeRequestSchema.parse(raw)),
  );
  handle(IPC.recordingOpen, (raw) =>
    services.recording.open(recordingOpenRequestSchema.parse(raw).lessonId),
  );
  handle(IPC.recordingWrite, (raw) => {
    const chunk = recordingChunkSchema.parse(raw);
    return services.recording.write(chunk.handle, chunk.bytes, chunk.position);
  });
  handle(IPC.recordingFinalize, (raw) =>
    services.recording.finalize(recordingHandleSchema.parse(raw)),
  );
  handle(IPC.recordingDiskSpace, () => services.recording.diskSpace());
  handle(IPC.uploadsList, () => services.uploads.list());
  handle(IPC.openExternal, (raw) => {
    if (typeof raw !== 'string' || !services.openExternal(raw)) {
      throw new Error('link not allowed');
    }
  });

  // Fire and forget from the renderer (`ipcRenderer.send`).
  listen(IPC.lessonsUpcoming, (raw) => {
    const parsed = upcomingSchema.safeParse(raw);
    if (parsed.success) services.lessons.setUpcoming(parsed.data);
  });
  listen(IPC.lessonActive, (raw) => {
    if (typeof raw === 'boolean') services.lessons.setActive(raw);
  });
}
