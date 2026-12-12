import { contextBridge, ipcRenderer } from 'electron';
import { IPC, appVersionSchema, type DesktopBridge } from '@videdoo/shared/desktop-bridge';

/** The only door between the renderer and Node: a small typed API on `window.desktopBridge`. */
const desktopBridge: DesktopBridge = {
  version: async () => appVersionSchema.parse(await ipcRenderer.invoke(IPC.version)),
};

contextBridge.exposeInMainWorld('desktopBridge', desktopBridge);
