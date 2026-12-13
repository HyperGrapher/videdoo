import { contextBridge, ipcRenderer } from 'electron';
import {
  IPC,
  appVersionSchema,
  authStatusSchema,
  authTokenSchema,
  desktopSettingsSchema,
  diskSpaceSchema,
  recordingHandleSchema,
  recordingResultSchema,
  screenSourceSchema,
  updateStatusSchema,
  uploadItemSchema,
  uploadProbeResultSchema,
  type DesktopBridge,
} from '@videdoo/shared/desktop-bridge';
import { z } from 'zod';

/** Subscribes to a main-to-renderer channel; returns the unsubscribe function. */
function subscribe<T>(channel: string, parse: (raw: unknown) => T, callback: (value: T) => void) {
  const listener = (_event: unknown, raw: unknown) => {
    const parsed = (() => {
      try {
        return { value: parse(raw) };
      } catch {
        return null;
      }
    })();
    if (parsed) callback(parsed.value);
  };
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

/**
 * The only door between the renderer and Node: a small typed API on `window.desktopBridge`.
 * Everything that comes back from the main process is checked with zod again here, so a bug on
 * one side cannot hand the page an unexpected shape.
 */
const desktopBridge: DesktopBridge = {
  version: async () => appVersionSchema.parse(await ipcRenderer.invoke(IPC.version)),
  auth: {
    status: async () => authStatusSchema.parse(await ipcRenderer.invoke(IPC.authStatus)),
    signIn: async () => {
      await ipcRenderer.invoke(IPC.authSignIn);
    },
    getToken: async () => authTokenSchema.nullable().parse(await ipcRenderer.invoke(IPC.authToken)),
    signOut: async () => {
      await ipcRenderer.invoke(IPC.authSignOut);
    },
    onChange: (callback) =>
      subscribe(IPC.authChanged, (raw) => authStatusSchema.parse(raw), callback),
  },
  screens: {
    list: async () => z.array(screenSourceSchema).parse(await ipcRenderer.invoke(IPC.screensList)),
    choose: async (choice) => {
      await ipcRenderer.invoke(IPC.screensChoose, choice);
    },
  },
  lessons: {
    setUpcoming: (lessons) => ipcRenderer.send(IPC.lessonsUpcoming, lessons),
    setActive: (active) => ipcRenderer.send(IPC.lessonActive, active),
    onOpen: (callback) =>
      subscribe(IPC.openLesson, (raw) => z.string().min(1).parse(raw), callback),
  },
  settings: {
    get: async () => desktopSettingsSchema.parse(await ipcRenderer.invoke(IPC.settingsGet)),
    set: async (patch) =>
      desktopSettingsSchema.parse(await ipcRenderer.invoke(IPC.settingsSet, patch)),
  },
  updates: {
    status: async () => updateStatusSchema.parse(await ipcRenderer.invoke(IPC.updateStatus)),
    onChange: (callback) =>
      subscribe(IPC.updateChanged, (raw) => updateStatusSchema.parse(raw), callback),
    install: async () => {
      await ipcRenderer.invoke(IPC.installUpdate);
    },
  },
  techCheck: {
    uploadProbe: async (request) =>
      uploadProbeResultSchema.parse(await ipcRenderer.invoke(IPC.uploadProbe, request)),
  },
  recording: {
    open: async (lessonId) =>
      recordingHandleSchema.parse(await ipcRenderer.invoke(IPC.recordingOpen, { lessonId })),
    writeChunk: async (handle, bytes, position) => {
      await ipcRenderer.invoke(IPC.recordingWrite, { handle, bytes, position });
    },
    finalize: async (handle) =>
      recordingResultSchema.parse(await ipcRenderer.invoke(IPC.recordingFinalize, handle)),
    diskSpace: async () => diskSpaceSchema.parse(await ipcRenderer.invoke(IPC.recordingDiskSpace)),
  },
  uploads: {
    list: async () => z.array(uploadItemSchema).parse(await ipcRenderer.invoke(IPC.uploadsList)),
    onProgress: (callback) =>
      subscribe(IPC.uploadsChanged, (raw) => z.array(uploadItemSchema).parse(raw), callback),
  },
  openExternal: async (url) => {
    await ipcRenderer.invoke(IPC.openExternal, url);
  },
};

contextBridge.exposeInMainWorld('desktopBridge', desktopBridge);
