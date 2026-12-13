import { z } from 'zod';

/** Result of `desktopBridge.version()`. Validated on both sides of the IPC boundary. */
export const appVersionSchema = z.object({
  version: z.string().min(1),
  platform: z.string().min(1),
});
export type AppVersion = z.infer<typeof appVersionSchema>;

/** Whether this computer holds a signed-in session. The token itself never leaves the main process. */
export const authStatusSchema = z.object({
  signedIn: z.boolean(),
  /** A sign-in is waiting for the person to finish it in the browser. */
  pending: z.boolean(),
});
export type AuthStatus = z.infer<typeof authStatusSchema>;

/** A short-lived Convex token (see convex/desktopAuth.ts). */
export const authTokenSchema = z.object({
  token: z.string().min(1),
  /** UTC ms. */
  expiresAt: z.number(),
});
export type AuthToken = z.infer<typeof authTokenSchema>;

/** One screen or window the teacher can share (our own picker, plan/06). */
export const screenSourceSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  kind: z.enum(['screen', 'window']),
  /** A small PNG as a data URL. */
  thumbnail: z.string(),
  /** The application's icon as a data URL, when the system has one. */
  appIcon: z.string().optional(),
});
export type ScreenSource = z.infer<typeof screenSourceSchema>;

/** What the teacher picked: one source, with or without the computer's sound. */
export const screenChoiceSchema = z.object({
  id: z.string().min(1),
  systemAudio: z.boolean(),
});
export type ScreenChoice = z.infer<typeof screenChoiceSchema>;

/** A lesson the tray reminds the teacher of. The renderer sends today's and tomorrow's lessons. */
export const upcomingLessonSchema = z.object({
  lessonId: z.string().min(1),
  studentName: z.string().max(200),
  /** UTC ms. */
  startsAt: z.number(),
  endsAt: z.number(),
});
export type UpcomingLesson = z.infer<typeof upcomingLessonSchema>;

export const desktopSettingsSchema = z.object({
  /** Start with Windows, hidden in the tray (plan/06 "Login"). */
  startAtLogin: z.boolean(),
  /** A notification a few minutes before each lesson. */
  lessonReminders: z.boolean(),
});
export type DesktopSettings = z.infer<typeof desktopSettingsSchema>;
export const DEFAULT_DESKTOP_SETTINGS: DesktopSettings = {
  startAtLogin: true,
  lessonReminders: true,
};

/** What the updater is doing, for a line on the home screen. */
export const updateStatusSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('idle') }),
  z.object({ state: z.literal('checking') }),
  z.object({ state: z.literal('downloading'), version: z.string(), percent: z.number() }),
  /** Downloaded; installs when the app quits, never during a lesson. */
  z.object({ state: z.literal('ready'), version: z.string() }),
  z.object({ state: z.literal('error'), message: z.string() }),
]);
export type UpdateStatus = z.infer<typeof updateStatusSchema>;

/**
 * An upload speed probe: the page cannot send it itself (the packaged page has no web origin R2
 * could allow), so the main process does, to a signed R2 URL the server made for the check.
 */
export const uploadProbeRequestSchema = z.object({
  url: z.string().url().max(4000),
  headers: z.record(z.string(), z.string()),
  bytes: z.number().int().min(1).max(10_000_000),
});
export type UploadProbeRequest = z.infer<typeof uploadProbeRequestSchema>;

export const uploadProbeResultSchema = z.object({
  ok: z.boolean(),
  /** How long the upload took. */
  seconds: z.number(),
});
export type UploadProbeResult = z.infer<typeof uploadProbeResultSchema>;

/** Recording settings (plan/07): the same numbers on both sides of the bridge. */
export const RECORDING = {
  width: 1280,
  height: 720,
  fps: 30,
  videoBitrate: 1_800_000,
  audioBitrate: 96_000,
  /** A keyframe at least this often, in seconds. */
  keyFrameIntervalSec: 2,
  /** A fragment is written to disk at least this often, in seconds: a crash loses about this much. */
  fragmentSec: 2,
  /** Warn before the lesson when less than this is free (2 GB). */
  minFreeBytes: 2_000_000_000,
} as const;

/** A recording that is being written; the handle is an opaque id from `recording.open`. */
export const recordingHandleSchema = z.object({
  id: z.string().min(1).max(100),
  lessonId: z.string().min(1).max(100),
});
export type RecordingHandle = z.infer<typeof recordingHandleSchema>;

export const recordingOpenRequestSchema = z.object({ lessonId: z.string().min(1).max(100) });

/** One piece of the fragmented MP4, written at `position` (writes are in order, never past the end). */
export const recordingChunkSchema = z.object({
  handle: recordingHandleSchema,
  // Structured clone hands over a Uint8Array (or a Buffer in tests); `instanceof` can fail across realms.
  bytes: z.custom<Uint8Array>(
    (value) => ArrayBuffer.isView(value) && value.byteLength <= 64 * 1024 * 1024,
    'not a chunk of at most 64 MiB',
  ),
  position: z.number().int().min(0),
});

/** What `finalize` leaves on disk. */
export const recordingResultSchema = z.object({
  /** The fast-start MP4, ready to upload. */
  path: z.string().min(1),
  bytes: z.number().int().min(0),
  durationSec: z.number().min(0),
});
export type RecordingResult = z.infer<typeof recordingResultSchema>;

export const diskSpaceSchema = z.object({
  /** Free bytes where recordings are kept, or null when the system does not say. */
  freeBytes: z.number().int().min(0).nullable(),
});
export type DiskSpace = z.infer<typeof diskSpaceSchema>;

/** Recording upload (plan/07 "Client side"): the same numbers for the uploader and its tests. */
export const UPLOAD = {
  /** Parts sent at the same time. */
  parallel: 3,
  /** How often the server is told how far the upload is. */
  progressEveryMs: 5000,
  /** A finished upload's local file is kept this long (plan/07: 7 days). */
  keepLocalDays: 7,
  /** After a network or sign-in problem the queue tries again this often. */
  retryEveryMs: 60_000,
} as const;

/**
 * Where a recording's upload stands:
 * - queued: waiting its turn; uploading: parts are going out;
 * - paused: a lesson is running, so the line is left free;
 * - waiting: the network or the sign-in failed, it tries again by itself;
 * - done: the recording is ready on the server; failed: it needs help (a code says why).
 */
export const uploadStateSchema = z.enum([
  'queued',
  'uploading',
  'paused',
  'waiting',
  'done',
  'failed',
]);
export type UploadState = z.infer<typeof uploadStateSchema>;

export const uploadItemSchema = z.object({
  lessonId: z.string().min(1).max(100),
  state: uploadStateSchema,
  bytesTotal: z.number().int().min(0),
  bytesUploaded: z.number().int().min(0),
  /** When the recording is due (UTC ms), once the server has said. */
  dueAt: z.number().nullable(),
  /** True when it became ready after the deadline. */
  late: z.boolean(),
  /** A short code for `failed` and `waiting`: `file-missing`, `signed-out`, `network`, a server code. */
  error: z.string().nullable(),
  doneAt: z.number().nullable(),
});
export type UploadItem = z.infer<typeof uploadItemSchema>;

/** IPC channel names, shared by main and preload so they cannot drift apart. */
export const IPC = {
  version: 'desktop:version',
  authStatus: 'desktop:auth:status',
  authSignIn: 'desktop:auth:sign-in',
  authToken: 'desktop:auth:token',
  authSignOut: 'desktop:auth:sign-out',
  authChanged: 'desktop:auth:changed',
  screensList: 'desktop:screens:list',
  screensChoose: 'desktop:screens:choose',
  lessonsUpcoming: 'desktop:lessons:upcoming',
  lessonActive: 'desktop:lesson:active',
  settingsGet: 'desktop:settings:get',
  settingsSet: 'desktop:settings:set',
  openExternal: 'desktop:open-external',
  updateStatus: 'desktop:update:status',
  updateChanged: 'desktop:update:changed',
  installUpdate: 'desktop:update:install',
  openLesson: 'desktop:open-lesson',
  uploadProbe: 'desktop:tech-check:upload-probe',
  recordingOpen: 'desktop:recording:open',
  recordingWrite: 'desktop:recording:write',
  recordingFinalize: 'desktop:recording:finalize',
  recordingDiskSpace: 'desktop:recording:disk-space',
  uploadsList: 'desktop:uploads:list',
  uploadsChanged: 'desktop:uploads:changed',
} as const;

/**
 * API that the preload script exposes as `window.desktopBridge`.
 * The renderer never imports Node or Electron; it uses only this (see plan/06).
 * Recording is M10, the upload of finished recordings M11.
 */
export interface DesktopBridge {
  version(): Promise<AppVersion>;
  auth: {
    status(): Promise<AuthStatus>;
    /** Opens the system browser. Resolves when the person has signed in; rejects when it fails. */
    signIn(): Promise<void>;
    /** A token for the Convex client, or null when signed out. Refreshed before it runs out. */
    getToken(): Promise<AuthToken | null>;
    signOut(): Promise<void>;
    onChange(callback: (status: AuthStatus) => void): () => void;
  };
  screens: {
    list(): Promise<ScreenSource[]>;
    /** Remembers the choice for the next `getDisplayMedia` call (or clears it with null). */
    choose(choice: ScreenChoice | null): Promise<void>;
  };
  lessons: {
    /** The tray reminds of these and shows the next one. */
    setUpcoming(lessons: UpcomingLesson[]): void;
    /** True from joining a lesson until leaving: no updates, and quitting asks first. */
    setActive(active: boolean): void;
    /** Called when a reminder notification is clicked. */
    onOpen(callback: (lessonId: string) => void): () => void;
  };
  settings: {
    get(): Promise<DesktopSettings>;
    set(settings: Partial<DesktopSettings>): Promise<DesktopSettings>;
  };
  updates: {
    status(): Promise<UpdateStatus>;
    onChange(callback: (status: UpdateStatus) => void): () => void;
    /** Quits and installs a downloaded update (the teacher chose to). */
    install(): Promise<void>;
  };
  techCheck: {
    /** Sends `bytes` of throwaway data to the signed URL and times it. Never rejects for a network error: `ok` is false. */
    uploadProbe(request: UploadProbeRequest): Promise<UploadProbeResult>;
  };
  recording: {
    /**
     * Starts a recording of the lesson: a new part file in `recordings/<lessonId>/`. A part left by
     * an earlier run (a crash, a restart) is kept and joined at `finalize`.
     */
    open(lessonId: string): Promise<RecordingHandle>;
    /** Appends a piece of the fragmented MP4. Resolves when it is on disk. */
    writeChunk(handle: RecordingHandle, bytes: Uint8Array, position: number): Promise<void>;
    /** Closes the part, joins all parts into one fast-start MP4 and checks it. */
    finalize(handle: RecordingHandle): Promise<RecordingResult>;
    /** Free space where recordings are kept (plan/07: warn under 2 GB). */
    diskSpace(): Promise<DiskSpace>;
  };
  uploads: {
    /** Every recording the app is uploading or has uploaded in the last days, soonest due first. */
    list(): Promise<UploadItem[]>;
    /** Called with the whole list whenever anything in it changes (progress, state). */
    onProgress(callback: (items: UploadItem[]) => void): () => void;
  };
  /** Opens a page of the web app (profile, availability, wallet, ...) in the system browser. */
  openExternal(url: string): Promise<void>;
}
