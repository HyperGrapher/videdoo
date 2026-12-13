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
} as const;

/**
 * API that the preload script exposes as `window.desktopBridge`.
 * The renderer never imports Node or Electron; it uses only this (see plan/06).
 * Recording and uploads come with M10 and M11.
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
  /** Opens a page of the web app (profile, availability, wallet, ...) in the system browser. */
  openExternal(url: string): Promise<void>;
}
